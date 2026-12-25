/**
 * Content · application/custom-field-values.ts
 * What one post, page or blog, or the shop, holds in the store's own fields.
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

import { referencesIn, type CustomFieldDefinition, type FieldOwner, type FieldReference } from '@deservefirst/contracts';

import type { StoredFieldValue } from '../../../core/entity-toolkit';
import {
  ContentInvariantError,
  fieldNameOf,
  fieldTarget,
  readFieldValue,
  storedFieldValue,
  valueCheck,
  valueRefusal,
  type ValueCheck,
  valueTypeOf,
} from '../domain';
import { addedReferences, referenceProblem, type RecordKind, type RecordLabel } from './field-references';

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
  /** This store's pages, posts or blogs among these ids. */
  readonly records?: (kind: RecordKind, ids: readonly string[]) => Promise<readonly RecordLabel[]>;
}

/** Whether this caller may look in the file library. Absent means yes. */
export interface FieldReader {
  readonly canSeeFiles?: boolean;
  /** Pages, posts and blogs, drafts among them. */
  readonly canSeeContent?: boolean;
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
    const check = valueCheck();

    for (const name of names) {
      await check.turn();
      const field = byName.get(name);
      if (!field) {
        throw new ContentInvariantError(`fields.${name}`, 'is not a field here', 'customField.error.unknown', { field: name });
      }
      const before = held.get(field.id) ?? null;
      const stored = storedFieldValue(field, sent[name], check);
      if (stored === before) continue;
      if (stored === null) {
        clear.push(field.id);
        continue;
      }
      const added = addedReferences(pointedAt(field, before), pointedAt(field, stored));
      const problem = await referenceProblem(field, added, this.references, reader.canSeeFiles !== false);
      if (problem) throw valueRefusal(fieldTarget(field), problem.detail, problem.reason, problem.params);
      put.push(rowOf(field, stored));
    }
    return { put, clear, kept: [] };
  }

  /** What these fields are called, as `namespace.key`. */
  async namesOf(definitionIds: ReadonlySet<string>): Promise<readonly string[]> {
    return (await this.definitions.list(this.owner)).filter(({ id }) => definitionIds.has(id)).map(fieldNameOf);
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
    const check = valueCheck();

    for (const field of await this.definitions.list(this.owner)) {
      await check.turn();
      const was = snapshot[field.id];
      const now = held.get(field.id) ?? null;
      if (was === undefined || was === now) continue;
      if (was === null) {
        // Taking a file off is a change to something this person cannot see.
        if (reader.canSeeFiles === false && pointedAt(field, now).some(({ kind }) => kind === 'file')) kept.push(field.name);
        else clear.push(field.id);
        continue;
      }
      const stored = await this.stillValid(field, was, reader, check);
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
  ): Promise<ReferenceLabels> {
    const definitions = await this.definitions.list(this.owner);
    return referenceLabels(
      definitions.flatMap((field) => referencesIn(field.type, values[fieldNameOf(field)])),
      this.references,
      reader,
    );
  }

  /** An old value by today's rules, or null when it can no longer be held. */
  private async stillValid(
    field: CustomFieldDefinition,
    was: string,
    reader: FieldReader,
    check: ValueCheck,
  ): Promise<string | null> {
    try {
      const stored = storedFieldValue(field, readFieldValue(field.type, was), check);
      if (stored === null) return null;
      const problem = await referenceProblem(field, pointedAt(field, stored), this.references, reader.canSeeFiles !== false);
      return problem === null ? stored : null;
    } catch (error) {
      if (error instanceof ContentInvariantError) return null;
      throw error;
    }
  }
}

const pointedAt = (field: CustomFieldDefinition, stored: string | null): readonly FieldReference[] =>
  stored === null ? [] : referencesIn(field.type, readFieldValue(field.type, stored));

/** Names for what is pointed at. What is gone, or not this person's to see, is left out. */
export interface ReferenceLabels {
  readonly entries: readonly EntryLabel[];
  readonly files: readonly FileLabel[];
  readonly records: readonly RecordLabel[];
}

export async function referenceLabels(
  references: readonly FieldReference[],
  look: FieldReferencePorts,
  reader: FieldReader = {},
): Promise<ReferenceLabels> {
  const ids = (kind: FieldReference['kind']) => [...new Set(references.filter((one) => one.kind === kind).map(({ id }) => id))];
  const entryIds = ids('entry');
  const records = async (kind: RecordKind) => {
    const named = reader.canSeeContent === false ? [] : ids(kind);
    return named.length === 0 ? [] : ((await look.records?.(kind, named)) ?? []);
  };
  const files = reader.canSeeFiles === false ? [] : await Promise.all(ids('file').map(look.file));
  return {
    entries: entryIds.length === 0 ? [] : await look.entries(entryIds),
    files: files.filter((file): file is FileLabel => file !== null),
    records: (await Promise.all((['page', 'article', 'blog'] as const).map(records))).flat(),
  };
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
