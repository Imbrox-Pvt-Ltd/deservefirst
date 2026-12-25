/**
 * Core · entity-toolkit/sql-custom-fields.repository.ts
 * `metafield_definitions`: what a store's own fields are.
 *
 * Here rather than in a module because the table is the platform's, and any
 * entity's metafields are described by it. It stores and finds; which fields a
 * record may have, and what their values may be, is the owning module's rule.
 *
 * `handle` holds the field's full name while it exists. The base table is
 * unique on (store, handle), so two people adding the same field at once is
 * settled by the database and not by who read first.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import type { QueryExecutor } from '../list-engine';
import { postgresDialect, type SqlDialect } from '../list-engine/dialect';
import { Query, and, as, col, compare, count, isNull, now, type Condition } from '../query';
import { requireStoreContext } from '../tenant-context';

const TABLE = 'metafield_definitions';

/** A definition in the table's own words. */
export interface StoredFieldDefinition {
  readonly id: string;
  readonly ownerEntity: string;
  readonly namespace: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  /** As stored: `single_line_text_field`. */
  readonly valueType: string;
  readonly validation: Readonly<Record<string, unknown>>;
  readonly onStorefront: boolean;
  /** Where it stands among its owner's fields. Null for one nobody has moved. */
  readonly position: number | null;
  readonly pinned: boolean;
  readonly filterable: boolean;
  readonly uniqueValues: boolean;
  readonly version: number;
}

type Row = Record<string, unknown>;

const UNMOVED = Number.MAX_SAFE_INTEGER;

const switchesOf = (field: Pick<StoredFieldDefinition, 'position' | 'pinned' | 'filterable' | 'uniqueValues'>) => ({
  position: field.position,
  pinned: field.pinned,
  filterable: field.filterable,
  unique_values: field.uniqueValues,
});

/** Somebody added the same field a moment earlier. */
export class FieldNameTakenError extends Error {
  constructor(name: string) {
    super(`"${name}" already exists.`);
    this.name = 'FieldNameTakenError';
  }
}

const nameOf = (field: Pick<StoredFieldDefinition, 'ownerEntity' | 'namespace' | 'key'>) =>
  `${field.ownerEntity}.${field.namespace}.${field.key}`;

function objectFrom(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object') return value as Record<string, unknown>;
  if (typeof value !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const toDefinition = (row: Row): StoredFieldDefinition => ({
  id: String(row.id),
  ownerEntity: String(row.owner_entity),
  namespace: String(row.namespace),
  key: String(row.metafield_key),
  name: String(row.name ?? row.metafield_key),
  description: (row.description as string | null) ?? null,
  valueType: String(row.value_type),
  validation: objectFrom(row.validation),
  onStorefront: row.storefront_access === 'public_read',
  position: row.position === null || row.position === undefined ? null : Number(row.position),
  pinned: row.pinned === true || Number(row.pinned) === 1,
  filterable: row.filterable === true || Number(row.filterable) === 1,
  uniqueValues: row.unique_values === true || Number(row.unique_values) === 1,
  version: Number(row.version),
});

export class SqlFieldDefinitionRepository {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE] });
  }

  private table() {
    requireStoreContext('metafields.definitions');
    return this.query.table<Row>(TABLE);
  }

  /** In the merchant's order; one nobody has moved comes after, in the order it was added. */
  async list(ownerEntities: readonly string[]): Promise<readonly StoredFieldDefinition[]> {
    const rows = await this.table()
      .whereIn('owner_entity', [...ownerEntities])
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .orderBy('id', 'ASC')
      .get();
    // Sorted here: where null stands in an order differs between databases. The sort keeps ties as they came.
    return rows.map(toDefinition).sort((a, b) => (a.position ?? UNMOVED) - (b.position ?? UNMOVED));
  }

  /** The fields that were deleted, whose values may still be there. */
  async deleted(ownerEntity: string): Promise<readonly StoredFieldDefinition[]> {
    const rows = await this.table().where('owner_entity', ownerEntity).whereNotNull('deleted_at').orderBy('deleted_at', 'DESC').get();
    return rows.map(toDefinition);
  }

  /** Puts these in the order given. One that is not here, or is another owner's, moves nothing. */
  async arrange(ownerEntity: string, ids: readonly string[]): Promise<void> {
    for (const [position, id] of ids.entries()) {
      await this.table().where('id', id).where('owner_entity', ownerEntity).whereNull('deleted_at').update({ position });
    }
  }

  async find(id: string): Promise<StoredFieldDefinition | null> {
    const row = await this.table().where('id', id).whereNull('deleted_at').first();
    return row ? toDefinition(row) : null;
  }

  /** Every row that ever had this name, the deleted ones marked, newest first. */
  async named(
    ownerEntity: string,
    namespace: string,
    key: string,
  ): Promise<readonly (StoredFieldDefinition & { readonly deleted: boolean })[]> {
    const rows = await this.table()
      .where('owner_entity', ownerEntity)
      .where('namespace', namespace)
      .where('metafield_key', key)
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => ({ ...toDefinition(row), deleted: row.deleted_at !== null }));
  }

  async insert(field: Omit<StoredFieldDefinition, 'id' | 'version'>): Promise<StoredFieldDefinition> {
    const id = randomUUID();
    await this.claim(field, () =>
      this.table().insert([
        {
          id,
          handle: nameOf(field),
          owner_entity: field.ownerEntity,
          namespace: field.namespace,
          metafield_key: field.key,
          name: field.name,
          description: field.description,
          value_type: field.valueType,
          validation: JSON.stringify(field.validation),
          storefront_access: field.onStorefront ? 'public_read' : 'none',
          admin_access: 'merchant_read_write',
          source: 'merchant',
          translatable: false,
          ...switchesOf(field),
          version: 1,
        },
      ]),
    );
    return { ...field, id, version: 1 };
  }

  /**
   * Writes what may change after a field exists. False when the row had moved.
   *
   * `revive` takes a deleted row back into use, with every value it still has.
   */
  async update(
    field: StoredFieldDefinition,
    expectedVersion: number,
    options: { readonly revive?: boolean } = {},
  ): Promise<boolean> {
    const row = this.table().where('id', field.id).where('version', expectedVersion);
    const target = options.revive ? row.whereNotNull('deleted_at') : row.whereNull('deleted_at');
    const affected = await this.claim(field, () =>
      target.update({
        name: field.name,
        description: field.description,
        storefront_access: field.onStorefront ? 'public_read' : 'none',
        validation: JSON.stringify(field.validation),
        ...switchesOf(field),
        version: expectedVersion + 1,
        updated_at: now(),
        ...(options.revive ? { handle: nameOf(field), deleted_at: null } : {}),
      }),
    );
    return affected > 0;
  }

  /** Hides the field everywhere. Its values stay, and so does the row that names them. */
  async remove(id: string): Promise<void> {
    await this.table()
      .where('id', id)
      .whereNull('deleted_at')
      .update({ deleted_at: now(), handle: null });
  }

  private async claim<T>(
    field: Pick<StoredFieldDefinition, 'ownerEntity' | 'namespace' | 'key'>,
    write: () => Promise<T>,
  ): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code))) {
        throw new FieldNameTakenError(nameOf(field));
      }
      throw error;
    }
  }
}

/** One value as it lies in its row. */
export interface StoredFieldValue {
  readonly definitionId: string;
  readonly namespace: string;
  readonly key: string;
  readonly valueType: string;
  readonly value: string;
}

/**
 * One entity's `*_metafields`, for any entity.
 *
 * A value belongs to the definition it was written under, not to the name: a
 * field deleted and added again as something else must not show what the first
 * one held.
 */
export class SqlFieldValueRepository {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    /** The satellite, e.g. `pages_metafields`. */
    private readonly tableName: string,
    dialect: SqlDialect = postgresDialect,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: [tableName] });
  }

  private table() {
    requireStoreContext(`${this.tableName}.values`);
    return this.query.table<Row>(this.tableName);
  }

  /** What a record holds, by definition id. A value with no definition is left out. */
  async forOwner(ownerId: string): Promise<ReadonlyMap<string, string>> {
    const rows = await this.table()
      .select('definition_id', 'value')
      .where('owner_id', ownerId)
      .get();
    return new Map(
      rows
        .filter((row) => row.definition_id && row.value !== null)
        .map((row) => [String(row.definition_id), String(row.value)]),
    );
  }

  /** In one statement, so a failure cannot leave a field with neither value. */
  async put(ownerId: string, values: readonly StoredFieldValue[]): Promise<void> {
    if (values.length === 0) return;
    await this.table().upsert(
      values.map((field) => ({
        id: randomUUID(),
        owner_id: ownerId,
        definition_id: field.definitionId,
        namespace: field.namespace,
        metafield_key: field.key,
        value_type: field.valueType,
        value: field.value,
      })),
      {
        conflict: ['store_id', 'owner_id', 'namespace', 'metafield_key'],
        update: ['definition_id', 'value_type', 'value'],
      },
    );
  }

  /**
   * How many records that still exist hold a value, by definition id. `among`
   * narrows the records, which it calls `o`.
   */
  async held(among?: Condition): Promise<ReadonlyMap<string, number>> {
    requireStoreContext(`${this.tableName}.values`);
    const owners = this.tableName.replace(/_metafields$/, '');
    // A store is its own scope: its table has an id where the others have `store_id`.
    const scope = col(owners === 'stores' ? 'o.id' : 'o.store_id');
    const rows = await this.query
      .table<Row>(this.tableName, { alias: 'm' })
      .select(as(col('m.definition_id'), 'definition_id'), as(count(), 'n'))
      .join(owners, and(compare(col('o.id'), '=', col('m.owner_id')), compare(scope, '=', col('m.store_id')), isNull(col('o.deleted_at')), ...(among ? [among] : [])), 'o')
      .whereNotNull('m.definition_id')
      .groupBy('m.definition_id')
      .get();
    return new Map(rows.map((row) => [String(row.definition_id), Number(row.n)]));
  }

  /** Every value of one field, in every record. */
  async erase(definitionId: string): Promise<void> {
    await this.table().where('definition_id', definitionId).delete();
  }

  /** Absent, not empty: a theme asks whether the field is there. */
  async clear(ownerId: string, definitionIds: readonly string[]): Promise<void> {
    if (definitionIds.length === 0) return;
    await this.table()
      .where('owner_id', ownerId)
      .whereIn('definition_id', [...definitionIds])
      .delete();
  }
}
