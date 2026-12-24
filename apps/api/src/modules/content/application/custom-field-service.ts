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
  canBeUnique,
  canFilterBy,
  type CustomFieldDefinition,
  type CustomFieldType,
  type FieldRules,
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
  fieldRulesFrom,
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
  arrange(ownerEntity: string, ids: readonly string[]): Promise<void>;
  deleted(ownerEntity: string): Promise<readonly StoredFieldDefinition[]>;
}

/** What records of one kind hold in fields that were deleted. */
export interface HeldFieldValues {
  /** How many existing records hold a value, by definition id. */
  held(): Promise<ReadonlyMap<string, number>>;
  /** For good, in the records and in their saved versions. */
  erase(definitionId: string): Promise<void>;
}

/** A deleted field with values left under it. */
export interface HiddenField {
  readonly id: string;
  readonly namespace: string;
  readonly key: string;
  readonly name: string;
  readonly type: CustomFieldType;
  readonly records: number;
}

export interface CustomFieldPorts {
  readonly values?: (owner: FieldOwner) => HeldFieldValues;
  /** Whether this store has that content type. */
  readonly contentTypeHere: (id: string) => Promise<boolean>;
  readonly emit?: (type: string, payload: Record<string, unknown>) => Promise<void>;
  /** A field came, went or changed, so what is indexed of these records is stale. */
  readonly fieldsChanged?: (owner: FieldOwner) => Promise<void>;
}

/** `rules` as they were sent: they are checked against the kind here. */
export type NewCustomField = Omit<CustomFieldDefinition, 'id' | 'version' | 'rules' | 'position' | 'pinned' | 'filterable' | 'uniqueValues'> & {
  readonly rules?: unknown;
  readonly pinned?: boolean;
  readonly filterable?: boolean;
  readonly uniqueValues?: boolean;
};

export interface CustomFieldPatch {
  readonly name?: string;
  readonly description?: string | null;
  readonly onStorefront?: boolean;
  readonly rules?: unknown;
  readonly pinned?: boolean;
  readonly filterable?: boolean;
  readonly uniqueValues?: boolean;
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
  const { metaobjectDefinitionId: contentTypeId, rules } = row.validation;
  return {
    id: row.id,
    owner,
    namespace: row.namespace,
    key: row.key,
    name: row.name,
    description: row.description,
    type,
    contentTypeId: typeof contentTypeId === 'string' ? contentTypeId : null,
    rules: typeof rules === 'object' && rules !== null ? rules : {},
    position: row.position,
    pinned: row.pinned,
    filterable: row.filterable,
    uniqueValues: row.uniqueValues,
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
    if (field.contentTypeId !== null) await this.assertTypesHere([field.contentTypeId], 'contentTypeId');
    const rules = await this.rulesOf(field.rules, field);
    const switches = switchesFor(field.type, { filterable: field.filterable === true, uniqueValues: field.uniqueValues === true });

    const ownerEntity = ownerEntityOf(field.owner);
    const same = await this.definitions.named(ownerEntity, field.namespace, field.key);
    if (same.some((row) => !row.deleted)) throw taken(field);

    // Asked for and not possible is said; not asked for, it waits behind the button.
    if (field.pinned === true) await this.assertRoomToPin(ownerEntity);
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
      validation: validationOf(field.contentTypeId, rules),
      onStorefront: field.onStorefront,
      // Last, after every one that has a place.
      position: existing.some(({ position }) => position !== null) ? existing.length : null,
      pinned: (field.pinned ?? true) && existing.filter(({ pinned }) => pinned).length < CUSTOM_FIELD_LIMITS.pinned,
      ...switches,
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
    const rules = patch.rules === undefined ? current.rules : await this.rulesOf(patch.rules, next);
    const pinned = patch.pinned ?? current.pinned;
    if (pinned && !current.pinned) await this.assertRoomToPin(row.ownerEntity);
    const switches = switchesFor(current.type, {
      filterable: patch.filterable ?? current.filterable,
      uniqueValues: patch.uniqueValues ?? current.uniqueValues,
    });
    const saved = await this.definitions.update(
      {
        ...row, name: next.name, description: next.description, onStorefront: next.onStorefront,
        validation: validationOf(current.contentTypeId, rules), pinned, ...switches,
      },
      version,
    );
    if (!saved) throw new StaleWriteError('CustomField', id, version, current.version);
    await this.changed(id, current.owner);
    return { ...next, rules, pinned, ...switches, version: version + 1 };
  }

  async delete(id: string): Promise<void> {
    const field = await this.get(id);
    await this.definitions.remove(id);
    await this.changed(id, field.owner);
  }

  /** The order of one kind of record's fields. Every field is named, so nobody moves one they did not see. */
  async arrange(owner: FieldOwner, ids: readonly string[]): Promise<readonly CustomFieldDefinition[]> {
    const here = await this.list(owner);
    if (new Set(ids).size !== ids.length || ids.length !== here.length || here.some(({ id }) => !ids.includes(id))) {
      throw new ContentInvariantError('ids', 'must name every field once', 'customField.error.order');
    }
    await this.definitions.arrange(ownerEntityOf(owner), ids);
    return this.list(owner);
  }

  /** The fields that were deleted and still have values, the last deleted first. */
  async hidden(owner: FieldOwner): Promise<readonly HiddenField[]> {
    const held = (await this.ports.values?.(owner).held()) ?? new Map<string, number>();
    return known(await this.definitions.deleted(ownerEntityOf(owner))).flatMap(({ id, namespace, key, name, type }) =>
      held.has(id) ? [{ id, namespace, key, name, type, records: held.get(id)! }] : [],
    );
  }

  /**
   * Destroys what a deleted field still holds. Whoever asks says how many
   * records they were shown; another number is refused with the right one.
   */
  async eraseHidden(owner: FieldOwner, id: string, recordsSeen: number): Promise<void> {
    const field = (await this.hidden(owner)).find((one) => one.id === id);
    if (!field) throw new CustomFieldNotFoundError(id);
    if (field.records !== recordsSeen) throw heldByOthers(field.records);
    await this.ports.values!(owner).erase(id);
  }

  private async rulesOf(sent: unknown, field: { readonly name: string; readonly type: CustomFieldType }): Promise<FieldRules> {
    const rules = fieldRulesFrom(sent, field, 'rules');
    if (rules.contentTypeIds) await this.assertTypesHere(rules.contentTypeIds, 'rules.contentTypeIds');
    return rules;
  }

  private async assertTypesHere(ids: readonly string[], field: string): Promise<void> {
    for (const id of ids) {
      if (await this.ports.contentTypeHere(id)) continue;
      throw new ContentInvariantError(field, 'this store has no such content type', 'customField.error.contentType');
    }
  }

  private async assertRoomToPin(ownerEntity: string): Promise<void> {
    const pinned = (await this.definitions.list([ownerEntity])).filter((field) => field.pinned).length;
    if (pinned < CUSTOM_FIELD_LIMITS.pinned) return;
    throw new ContentInvariantError('pinned', `at most ${CUSTOM_FIELD_LIMITS.pinned} are pinned`, 'customField.error.pinned', { max: CUSTOM_FIELD_LIMITS.pinned });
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
    await this.ports.fieldsChanged?.(owner);
  }
}

const validationOf = (contentTypeId: string | null, rules: FieldRules) => ({
  ...(contentTypeId ? { metaobjectDefinitionId: contentTypeId } : {}),
  ...(Object.keys(rules).length > 0 ? { rules } : {}),
});

/** A switch its kind cannot have is refused, not dropped: a field exists to be asked about. */
function switchesFor(type: CustomFieldType, wanted: { readonly filterable: boolean; readonly uniqueValues: boolean }) {
  if (wanted.filterable && !canFilterBy(type)) {
    throw new ContentInvariantError('filterable', 'lists cannot be narrowed by this kind', 'customField.error.filterable');
  }
  if (wanted.uniqueValues && !canBeUnique(type)) {
    throw new ContentInvariantError('uniqueValues', 'values of this kind cannot be kept unique', 'customField.error.uniqueValues');
  }
  return wanted;
}

const wording = (text: { readonly name: string; readonly description: string | null }) => ({
  name: text.name.trim(),
  description: text.description?.trim() || null,
});

export const heldByOthers = (count: number) =>
  new ContentInvariantError('records', `${count} records hold a value`, 'customField.error.held', { count });

const taken = (field: { readonly namespace: string; readonly key: string }) =>
  new ContentInvariantError('key', 'another field already has this name', 'customField.error.taken', {
    field: `${field.namespace}.${field.key}`,
  });
