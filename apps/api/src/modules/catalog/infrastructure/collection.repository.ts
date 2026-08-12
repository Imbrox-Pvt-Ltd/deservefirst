/**
 * Catalog · infrastructure/collection.repository.ts
 * Persistence for the Collection aggregate. Conditions and exclusions are stored
 * as JSON rather than rows: they are read and written only as a whole set, and a
 * table would add joins and ordering concerns for no query we intend to run.
 * Layer: infrastructure.
 */

import { type Connection, type ListQuery, type StoreId } from '@deservefirst/contracts';

import { StaleWriteError } from '../../../core/entity-toolkit';
import { ListEngine, type QueryExecutor } from '../../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../../core/list-engine/dialect';
import { Query, escapeLikeTerm, like, col, now } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { TranslationPort } from '../../../core/entity-toolkit';
import { collectionResource } from '../contracts';
import type { Collection, Condition } from '../domain';
import type { CollectionRepository } from '../application';

const TABLE = 'collections';

interface CollectionRow extends Record<string, unknown> {
  id: string;
  handle: string;
  title: string;
  description: string | null;
  type: string;
  match: string;
  conditions: unknown;
  exclusions: unknown;
  product_ids: unknown;
  sort_order: string;
  version: number;
}

export class CollectionRepositoryImpl implements CollectionRepository {
  private readonly listEngine: ListEngine;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * `collections` is declared store-scoped, so no statement here names a
     * tenant — including the insert, whose VALUES the adapter fills in.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [TABLE],
    }),
  ) {
    this.listEngine = new ListEngine(executor);
  }

  /**
   * Where this collection's other languages live (**B53-005**).
   *
   * Set by the composition root beside the product's, and for the same reason:
   * it is the collection's own storage, so it belongs on the port that owns
   * that storage rather than on the service.
   */
  translations?: TranslationPort;

  private storeId(): StoreId {
    return requireStoreContext('catalog.collections').storeId;
  }

  private collections() {
    // Kept so a call with no store in context fails here, naming this module,
    // rather than inside the adapter.
    this.storeId();
    return this.query.table<CollectionRow>(TABLE);
  }

  async findById(id: string): Promise<Collection | null> {
    const row = await this.collections().where('id', id).whereNull('deleted_at').first();
    return row ? toDomain(row) : null;
  }

  /** A collection at an address, for the import's `byName` (**B44-001**). */
  async findByHandle(handle: string): Promise<Collection | null> {
    const row = await this.collections().where('handle', handle).whereNull('deleted_at').first();
    return row ? toDomain(row) : null;
  }

  async takenHandles(prefix: string): Promise<ReadonlySet<string>> {
    /**
     * The prefix is escaped before the wildcard is appended.
     *
     * It was not, and a handle holding `_` — which `LIKE` reads as "any single
     * character" — matched handles that merely resembled it. The effect was
     * mild in the direction it failed: the generator saw more taken handles
     * than there were and reached for a suffix it did not need. It is still a
     * question answered wrongly, and it costs one call to fix.
     */
    const rows = await this.collections()
      .select('handle')
      .whereCondition(like(col('handle'), `${escapeLikeTerm(prefix)}%`))
      .get();
    return new Set(rows.map((row) => String(row.handle)));
  }

  async list(query: ListQuery): Promise<Connection<Collection>> {
    const connection = await this.listEngine.list<CollectionRow>({
      resource: collectionResource,
      tableName: TABLE,
      query,
      dialect: this.dialect,
    });
    return { ...connection, nodes: connection.nodes.map(toDomain) };
  }

  async insert(collection: Collection): Promise<Collection> {
    await this.collections().insert([
      {
        id: collection.id,
        handle: collection.handle,
        title: collection.title,
        description: collection.description,
        type: collection.type,
        match: collection.match,
        conditions: JSON.stringify(collection.conditions),
        exclusions: JSON.stringify(collection.exclusions),
        product_ids: JSON.stringify(collection.productIds),
        sort_order: collection.sortOrder,
        version: collection.version,
      },
    ]);
    return collection;
  }

  /**
   * The version is in the WHERE, so a stale write touches nothing and says so.
   *
   * This method used to branch on the dialect to learn that: `RETURNING` on
   * Postgres, the driver's affected count on MySQL, and a hand-written refusal
   * for an executor that could report neither. All three were the adapter's job
   * and are now gone — the same branch Batch 30 deleted from the partner
   * repository, one module further in.
   */
  async update(collection: Collection, expectedVersion: number): Promise<Collection> {
    const affected = await this.collections()
      .where('id', collection.id)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({
        handle: collection.handle,
        title: collection.title,
        description: collection.description,
        type: collection.type,
        match: collection.match,
        conditions: JSON.stringify(collection.conditions),
        exclusions: JSON.stringify(collection.exclusions),
        product_ids: JSON.stringify(collection.productIds),
        sort_order: collection.sortOrder,
        version: collection.version,
        updated_at: now(),
      });

    if (affected === 0) {
      throw new StaleWriteError('Collection', collection.id, expectedVersion, collection.version);
    }
    return collection;
  }

  async softDelete(id: string): Promise<void> {
    await this.collections().where('id', id).update({ deleted_at: now() });
  }
}

function toDomain(row: CollectionRow): Collection {
  return {
    id: row.id,
    handle: row.handle,
    title: row.title,
    description: row.description ?? '',
    type: row.type as Collection['type'],
    match: row.match as Collection['match'],
    conditions: parseConditions(row.conditions),
    exclusions: parseConditions(row.exclusions),
    productIds: parseStrings(row.product_ids),
    sortOrder: row.sort_order as Collection['sortOrder'],
    version: Number(row.version),
  };
}

function parseConditions(value: unknown): Condition[] {
  const parsed = parseJson(value);
  return Array.isArray(parsed) ? (parsed as Condition[]) : [];
}

function parseStrings(value: unknown): string[] {
  const parsed = parseJson(value);
  return Array.isArray(parsed) ? parsed.map(String) : [];
}

function parseJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return null;
}
