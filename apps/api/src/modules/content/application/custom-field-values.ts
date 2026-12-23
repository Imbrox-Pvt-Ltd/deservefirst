/**
 * Content · application/custom-field-values.ts
 * What one post, page or blog holds in the store's own fields.
 *
 * Everything that can be refused is refused in `prepare`, before the record it
 * belongs to is written; `write` then only stores. The record's own version is
 * what two people saving at once compete for, so these need none of their own.
 *
 * A reference may only name this store's records, and only ones the person can
 * see. One the record already holds is left alone: its target may be gone, and
 * the rest must stay editable.
 * Layer: application.
 */

import type { CustomFieldDefinition, FieldOwner } from '@deservefirst/contracts';

import type { StoredFieldValue } from '../../../core/entity-toolkit';
import {
  ContentInvariantError,
  fieldNameOf,
  fieldTarget,
  idsIn,
  readFieldValue,
  storedFieldValue,
  valueRefusal,
  valueTypeOf,
} from '../domain';

/** What a caller sends and reads, by `namespace.key`. Null clears a field. */
export type FieldValues = Readonly<Record<string, unknown>>;

/**
 * A record's fields as a saved version keeps them, by definition id.
 *
 * Every field there was is named, empty ones as null, so a field added since
 * can be told from one that was empty then.
 */
export type FieldSnapshot = Readonly<Record<string, string | null>>;

export interface FieldValueStore {
  forOwner(ownerId: string): Promise<ReadonlyMap<string, string>>;
  put(ownerId: string, values: readonly StoredFieldValue[]): Promise<void>;
  clear(ownerId: string, definitionIds: readonly string[]): Promise<void>;
}

/** What a chosen entry or file is called, for whoever is looking at the form. */
export interface EntryLabel {
  readonly id: string;
  readonly contentTypeId: string;
  readonly name: string;
  readonly status: 'draft' | 'published';
}

export interface FileLabel {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly alt: string;
  readonly mimeType: string;
}

export interface FieldReferencePorts {
  /** This store's entries among these ids, in no order. */
  readonly entries: (ids: readonly string[]) => Promise<readonly EntryLabel[]>;
  readonly file: (id: string) => Promise<FileLabel | null>;
}

/** Whether this caller may look in the file library. Absent means yes. */
export interface FieldReader {
  readonly canSeeFiles?: boolean;
}

/** Checked and ready to store. */
export interface PreparedFields {
  readonly put: readonly StoredFieldValue[];
  readonly clear: readonly string[];
  /** Names of fields a restore left as they are, because what they held is gone. */
  readonly kept: readonly string[];
}

const NOTHING: PreparedFields = { put: [], clear: [], kept: [] };

export const fieldsMove = (prepared: PreparedFields): boolean =>
  prepared.put.length > 0 || prepared.clear.length > 0;

export class RecordFields {
  constructor(
    private readonly owner: FieldOwner,
    private readonly definitions: { list(owner: FieldOwner): Promise<readonly CustomFieldDefinition[]> },
    private readonly values: FieldValueStore,
    private readonly references: FieldReferencePorts,
  ) {}

  /** The values of the fields that exist now. A deleted field's are not offered. */
  async read(ownerId: string): Promise<FieldValues> {
    const definitions = await this.definitions.list(this.owner);
    if (definitions.length === 0) return {};
    const held = await this.values.forOwner(ownerId);
    return Object.fromEntries(
      definitions.flatMap((field) => {
        const stored = held.get(field.id);
        return stored === undefined ? [] : [[fieldNameOf(field), readFieldValue(field.type, stored)]];
      }),
    );
  }

  /** Checks what was sent. `ownerId` is null for a record that is not there yet. */
  async prepare(
    ownerId: string | null,
    sent: FieldValues | undefined,
    reader: FieldReader = {},
  ): Promise<PreparedFields> {
    const names = Object.keys(sent ?? {});
    if (!sent || names.length === 0) return NOTHING;

    const byName = new Map(
      (await this.definitions.list(this.owner)).map((field) => [fieldNameOf(field), field]),
    );
    const held = ownerId ? await this.values.forOwner(ownerId) : new Map<string, string>();
    const put: StoredFieldValue[] = [];
    const clear: string[] = [];

    for (const name of names) {
      const field = byName.get(name);
      if (!field) {
        throw new ContentInvariantError(`fields.${name}`, 'is not a field here', 'customField.error.unknown', { field: name });
      }
      const before = held.get(field.id) ?? null;
      const stored = storedFieldValue(field, sent[name]);
      if (stored === before) continue;
      if (stored === null) {
        clear.push(field.id);
        continue;
      }
      const already = new Set(idsIn(field.type, before));
      const added = idsIn(field.type, stored).filter((id) => !already.has(id));
      if ((await this.missing(field, added, reader)).size > 0) {
        throw valueRefusal(fieldTarget(field), 'links to something this store does not have', 'metaobject.reference.unknown');
      }
      put.push(rowOf(field, stored));
    }
    return { put, clear, kept: [] };
  }

  async write(ownerId: string, prepared: PreparedFields): Promise<void> {
    await this.values.clear(ownerId, prepared.clear);
    await this.values.put(ownerId, prepared.put);
  }

  /** What a saved version should remember. */
  async snapshot(ownerId: string): Promise<FieldSnapshot> {
    const definitions = await this.definitions.list(this.owner);
    const held = await this.values.forOwner(ownerId);
    return Object.fromEntries(definitions.map(({ id }) => [id, held.get(id) ?? null]));
  }

  /** A version's values, as somebody choosing between versions reads them. */
  async describe(
    snapshots: readonly (FieldSnapshot | null)[],
  ): Promise<readonly FieldValues[]> {
    const definitions = await this.definitions.list(this.owner);
    return snapshots.map((snapshot) =>
      Object.fromEntries(
        definitions.flatMap((field) => {
          const stored = snapshot?.[field.id];
          return stored ? [[fieldNameOf(field), readFieldValue(field.type, stored)]] : [];
        }),
      ),
    );
  }

  /**
   * What putting a version back means for the fields.
   *
   * Checked again by today's rules, as a restored body is. A field deleted
   * since is not brought back, one added since is left alone, and a reference
   * that is gone or that this person may not see is not restored: that field
   * keeps what it holds now, and its name is reported.
   */
  async prepareRestore(
    ownerId: string,
    snapshot: FieldSnapshot | null,
    reader: FieldReader = {},
  ): Promise<PreparedFields> {
    if (!snapshot) return NOTHING;
    const held = await this.values.forOwner(ownerId);
    const put: StoredFieldValue[] = [];
    const clear: string[] = [];
    const kept: string[] = [];

    for (const field of await this.definitions.list(this.owner)) {
      const was = snapshot[field.id];
      const now = held.get(field.id) ?? null;
      if (was === undefined || was === now) continue;
      if (was === null) {
        // Taking a file off is a change to something this person cannot see.
        if (field.type === 'file_reference' && reader.canSeeFiles === false) kept.push(field.name);
        else clear.push(field.id);
        continue;
      }
      const stored = await this.stillValid(field, was, reader);
      if (stored === null) kept.push(field.name);
      else if (stored !== now) put.push(rowOf(field, stored));
    }
    return { put, clear, kept };
  }

  /** The copy of a record holds what the original does, in the fields that exist. */
  async copy(fromId: string, toId: string): Promise<void> {
    const held = await this.values.forOwner(fromId);
    if (held.size === 0) return;
    const definitions = await this.definitions.list(this.owner);
    await this.values.put(
      toId,
      definitions.flatMap((field) => {
        const stored = held.get(field.id);
        return stored === undefined ? [] : [rowOf(field, stored)];
      }),
    );
  }

  /** Names for everything a record's fields point at, that this person may see. */
  async labels(
    values: FieldValues,
    reader: FieldReader = {},
  ): Promise<{ readonly entries: readonly EntryLabel[]; readonly files: readonly FileLabel[] }> {
    const definitions = await this.definitions.list(this.owner);
    const entryIds = new Set<string>();
    const fileIds = new Set<string>();
    for (const field of definitions) {
      const value = values[fieldNameOf(field)];
      if (value === undefined) continue;
      const into = field.type === 'file_reference' ? fileIds : entryIds;
      const stored = Array.isArray(value) ? JSON.stringify(value) : String(value);
      for (const id of idsIn(field.type, stored)) into.add(id);
    }
    const files = reader.canSeeFiles === false ? [] : await Promise.all([...fileIds].map(this.references.file));
    return {
      entries: entryIds.size === 0 ? [] : await this.references.entries([...entryIds]),
      files: files.filter((file): file is FileLabel => file !== null),
    };
  }

  /** An old value by today's rules, or null when it can no longer be held. */
  private async stillValid(
    field: CustomFieldDefinition,
    was: string,
    reader: FieldReader,
  ): Promise<string | null> {
    try {
      const stored = storedFieldValue(field, readFieldValue(field.type, was));
      if (stored === null) return null;
      const gone = await this.missing(field, idsIn(field.type, stored), reader);
      return gone.size === 0 ? stored : null;
    } catch (error) {
      if (error instanceof ContentInvariantError) return null;
      throw error;
    }
  }

  /** Which of these a field may not point at: not here, not its type, not visible. */
  private async missing(
    field: CustomFieldDefinition,
    ids: readonly string[],
    reader: FieldReader,
  ): Promise<ReadonlySet<string>> {
    if (ids.length === 0) return new Set();
    if (field.type === 'file_reference') {
      const file = reader.canSeeFiles === false ? null : await this.references.file(ids[0]!);
      return new Set(file ? [] : ids);
    }
    const here = await this.references.entries(ids);
    const fits = new Set(here.filter((entry) => entry.contentTypeId === field.contentTypeId).map(({ id }) => id));
    return new Set(ids.filter((id) => !fits.has(id)));
  }
}

const rowOf = (field: CustomFieldDefinition, value: string): StoredFieldValue => ({
  definitionId: field.id,
  namespace: field.namespace,
  key: field.key,
  valueType: valueTypeOf(field.type),
  value,
});

/** A saved version, with its fields as a person reads them in place of how they are kept. */
export type WithFields<T extends { readonly customFields: FieldSnapshot | null }> = Omit<T, 'customFields'> & {
  readonly fields: FieldValues;
};

export async function withFieldValues<T extends { readonly customFields: FieldSnapshot | null }>(
  versions: readonly T[],
  fields: RecordFields | undefined,
): Promise<readonly WithFields<T>[]> {
  const described = await fields?.describe(versions.map((version) => version.customFields));
  return versions.map(({ customFields: _kept, ...version }, at) => ({ ...version, fields: described?.[at] ?? {} }));
}
