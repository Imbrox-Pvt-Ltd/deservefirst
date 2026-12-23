/**
 * Content · application/custom-field-service.ts
 * The fields a store defines for its posts, pages and blogs.
 *
 * Deleting one hides it, everywhere, and destroys nothing: the values stay
 * under it. Adding the same field again, holding the same thing, takes the old
 * one back into use with those values, so a delete by mistake can be undone by
 * anybody who remembers what the field was called.
 * Layer: application.
 */

import {
  CUSTOM_FIELD_LIMITS,
  type CustomFieldDefinition,
  type FieldOwner,
  FIELD_OWNERS,
} from '@deservefirst/contracts';

import {
  FieldNameTakenError,
  StaleWriteError,
  type StoredFieldDefinition,
} from '../../../core/entity-toolkit';
import {
  assertFieldDefinitionValid,
  ContentInvariantError,
  fieldTypeOf,
  ownerEntityOf,
  ownerOf,
  valueTypeOf,
} from '../domain';
import { CONTENT_EVENTS } from '../events';

/** Where definitions are kept; core's repository, seen from here. */
export interface FieldDefinitionStore {
  list(ownerEntities: readonly string[]): Promise<readonly StoredFieldDefinition[]>;
  find(id: string): Promise<StoredFieldDefinition | null>;
  named(
    ownerEntity: string,
    namespace: string,
    key: string,
  ): Promise<readonly (StoredFieldDefinition & { readonly deleted: boolean })[]>;
  insert(field: Omit<StoredFieldDefinition, 'id' | 'version'>): Promise<StoredFieldDefinition>;
  update(
    field: StoredFieldDefinition,
    expectedVersion: number,
    options?: { readonly revive?: boolean },
  ): Promise<boolean>;
  remove(id: string): Promise<void>;
}

export interface CustomFieldPorts {
  /** Whether this store has that content type. */
  readonly contentTypeHere: (id: string) => Promise<boolean>;
  readonly emit?: (type: string, payload: Record<string, unknown>) => Promise<void>;
}

export type NewCustomField = Omit<CustomFieldDefinition, 'id' | 'version'>;

export interface CustomFieldPatch {
  readonly name?: string;
  readonly description?: string | null;
  readonly onStorefront?: boolean;
}

export class CustomFieldNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  readonly reason = 'customField.error.missing';
  constructor(id: string) {
    super(`No custom field "${id}" in this store.`);
    this.name = 'CustomFieldNotFoundError';
  }
}

/** A stored row as the API speaks of it. Null for a kind or type not offered here. */
export function toCustomField(row: StoredFieldDefinition): CustomFieldDefinition | null {
  const owner = ownerOf(row.ownerEntity);
  const type = fieldTypeOf(row.valueType);
  if (!owner || !type) return null;
  const contentTypeId = row.validation.metaobjectDefinitionId;
  return {
    id: row.id,
    owner,
    namespace: row.namespace,
    key: row.key,
    name: row.name,
    description: row.description,
    type,
    contentTypeId: typeof contentTypeId === 'string' ? contentTypeId : null,
    onStorefront: row.onStorefront,
    version: row.version,
  };
}

const known = (rows: readonly StoredFieldDefinition[]): CustomFieldDefinition[] =>
  rows.map(toCustomField).filter((field): field is CustomFieldDefinition => field !== null);

export class CustomFieldService {
  constructor(
    private readonly definitions: FieldDefinitionStore,
    private readonly ports: CustomFieldPorts,
  ) {}

  async list(owner?: FieldOwner): Promise<readonly CustomFieldDefinition[]> {
    return known(await this.definitions.list((owner ? [owner] : FIELD_OWNERS).map(ownerEntityOf)));
  }

  async get(id: string): Promise<CustomFieldDefinition> {
    const row = await this.definitions.find(id);
    const field = row && toCustomField(row);
    if (!field) throw new CustomFieldNotFoundError(id);
    return field;
  }

  async create(input: NewCustomField): Promise<CustomFieldDefinition> {
    const field: NewCustomField = { ...input, ...wording(input) };
    assertFieldDefinitionValid(field);
    if (field.contentTypeId !== null && !(await this.ports.contentTypeHere(field.contentTypeId))) {
      throw new ContentInvariantError(
        'contentTypeId',
        'this store has no such content type',
        'customField.error.contentType',
      );
    }

    const ownerEntity = ownerEntityOf(field.owner);
    const same = await this.definitions.named(ownerEntity, field.namespace, field.key);
    if (same.some((row) => !row.deleted)) throw taken(field);

    const existing = await this.definitions.list([ownerEntity]);
    if (existing.length >= CUSTOM_FIELD_LIMITS.definitions) {
      throw new ContentInvariantError(
        'name',
        `at most ${CUSTOM_FIELD_LIMITS.definitions} fields`,
        'customField.error.tooMany',
        { max: CUSTOM_FIELD_LIMITS.definitions },
      );
    }

    const stored = {
      ownerEntity,
      namespace: field.namespace,
      key: field.key,
      name: field.name,
      description: field.description,
      valueType: valueTypeOf(field.type),
      validation: field.contentTypeId ? { metaobjectDefinitionId: field.contentTypeId } : {},
      onStorefront: field.onStorefront,
    };
    // The one it replaces must hold the same thing, or its values would not fit.
    const before = same.find((row) => {
      const was = toCustomField(row);
      return was?.type === field.type && was.contentTypeId === field.contentTypeId;
    });

    try {
      const saved = before ? await this.revive(before, stored) : await this.definitions.insert(stored);
      await this.changed(saved.id, field.owner);
      return toCustomField(saved)!;
    } catch (error) {
      throw error instanceof FieldNameTakenError ? taken(field) : error;
    }
  }

  /** Name, description and who may see it. The rest is fixed once a field exists. */
  async update(id: string, version: number, patch: CustomFieldPatch): Promise<CustomFieldDefinition> {
    const row = await this.definitions.find(id);
    const current = row && toCustomField(row);
    if (!row || !current) throw new CustomFieldNotFoundError(id);

    const next = {
      ...current,
      ...wording({
        name: patch.name ?? current.name,
        description: patch.description === undefined ? current.description : patch.description,
      }),
      onStorefront: patch.onStorefront ?? current.onStorefront,
    };
    assertFieldDefinitionValid(next);
    const saved = await this.definitions.update(
      { ...row, name: next.name, description: next.description, onStorefront: next.onStorefront },
      version,
    );
    if (!saved) throw new StaleWriteError('CustomField', id, version, current.version);
    await this.changed(id, current.owner);
    return { ...next, version: version + 1 };
  }

  async delete(id: string): Promise<void> {
    const field = await this.get(id);
    await this.definitions.remove(id);
    await this.changed(id, field.owner);
  }

  private async revive(
    before: StoredFieldDefinition,
    wanted: Omit<StoredFieldDefinition, 'id' | 'version'>,
  ): Promise<StoredFieldDefinition> {
    const back = { ...before, ...wanted };
    const done = await this.definitions.update(back, before.version, { revive: true });
    // Somebody else took it back first, which is the same as adding it first.
    if (!done) throw new FieldNameTakenError(before.key);
    return { ...back, version: before.version + 1 };
  }

  private async changed(id: string, owner: FieldOwner): Promise<void> {
    await this.ports.emit?.(CONTENT_EVENTS.fieldDefinitionChanged, { definitionId: id, owner });
  }
}

const wording = (text: { readonly name: string; readonly description: string | null }) => ({
  name: text.name.trim(),
  description: text.description?.trim() || null,
});

const taken = (field: { readonly namespace: string; readonly key: string }) =>
  new ContentInvariantError('key', 'another field already has this name', 'customField.error.taken', {
    field: `${field.namespace}.${field.key}`,
  });
