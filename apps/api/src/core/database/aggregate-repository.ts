/**
 * Core · database/aggregate-repository.ts
 * The persistence mechanics every aggregate repository repeats: store scoping,
 * dialect-correct placeholders and quoting, keyset listing, and — the one worth
 * centralising — an optimistic-concurrency update that decides success from the
 * driver's affected-row count.
 *
 * That last part is why this exists. Re-reading the version to decide whether an
 * UPDATE matched is unsound: by the time the loser reads it, the winner has
 * already stored the value it expected, so a lost update reports success. That
 * bug was written once, found once, and would have been copied into every new
 * repository — this file is what stops the sixth author from getting it wrong.
 *
 * A subclass says what its table is and how a row maps to and from the domain.
 * It does not restate any of the above.
 * Layer: core/database.
 */

import {
  type Connection,
  type ListQuery,
  type ResourceDefinition,
  type StoreId,
} from '@deservefirst/contracts';

import { StaleWriteError } from '../entity-toolkit';
import { ListEngine, type QueryExecutor } from '../list-engine';
import { type SqlDialect } from '../list-engine/dialect';
import { Query, add, col, contains, now } from '../query';
import { requireStoreContext } from '../tenant-context';

/** The shape every aggregate exposes to the repository base. */
export interface VersionedAggregate {
  readonly id: string;
  readonly version: number;
}

/** An executor that can report how many rows a write touched. */
interface AffectedRowsExecutor extends QueryExecutor {
  execute?: (sql: string, parameters: readonly unknown[]) => Promise<{ affectedRows: number }>;
}

export abstract class SqlAggregateRepository<
  TDomain extends VersionedAggregate,
  TRow extends Record<string, unknown>,
> {
  private readonly listEngine: ListEngine;
  /**
   * This class's own Query Adapter.
   *
   * Built here rather than injected, because a `SqlAggregateRepository` is
   * store-scoped BY CONSTRUCTION — every statement it has ever written carried
   * `store_id`, and `storeId()` refuses without a store in context. So the one
   * thing the adapter needs to know about this table is already true, and
   * saying it here migrates every subclass at once instead of asking forty
   * constructors to thread a parameter through.
   *
   * `list()` still goes through `ListEngine`: its keyset pager, filters and
   * facets are correct and heavily used, and rewriting them under time pressure
   * to reach the same answer is not progress (§4.10.3 — later sweep).
   */
  private adapterInstance: Query | null = null;

  constructor(
    protected readonly executor: QueryExecutor,
    protected readonly dialect: SqlDialect,
  ) {
    this.listEngine = new ListEngine(executor);
  }

  /**
   * Built on first use, not in the constructor.
   *
   * `tableName` is abstract, and a subclass's field initialisers run AFTER
   * `super()` — so reading it from the constructor gets `undefined`, and the
   * adapter would be scoped to a table called "undefined". Which is to say the
   * tenant predicate would silently never be injected. TypeScript catches this
   * one; the lazy getter is the fix rather than the workaround.
   */
  protected get adapter(): Query {
    this.adapterInstance ??= new Query(this.executor, this.dialect, {
      storeScopedTables: [this.tableName],
    });
    return this.adapterInstance;
  }

  /** The physical table. */
  protected abstract readonly tableName: string;
  /** Used for listing, and for the field/column mapping the engine applies. */
  protected abstract readonly resource: ResourceDefinition;
  /** Names the operation in tenant-context errors, e.g. "inventory.transfers". */
  protected abstract readonly operation: string;

  protected abstract toDomain(row: TRow): TDomain;
  /** Column values for insert and update, excluding id, store_id and version. */
  protected abstract toColumns(entity: TDomain): Record<string, unknown>;

  protected storeId(): StoreId {
    return requireStoreContext(this.operation).storeId;
  }

  protected q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  protected args(count: number): string[] {
    return Array.from({ length: count }, (_, index) => this.dialect.placeholder(index + 1));
  }

  async findById(id: string): Promise<TDomain | null> {
    const row = await this.adapter
      .table<TRow>(this.tableName)
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? this.toDomain(row) : null;
  }

  async list(query: ListQuery): Promise<Connection<TDomain>> {
    const connection = await this.listEngine.list<TRow>({
      resource: this.resource,
      tableName: this.tableName,
      query,
      dialect: this.dialect,
    });
    return { ...connection, nodes: connection.nodes.map((row) => this.toDomain(row)) };
  }

  async insert(entity: TDomain): Promise<TDomain> {
    /**
     * `store_id` is no longer written here — the adapter puts it in the VALUES.
     * This write also used to go through `query()`, which reports rows rather
     * than an affected count, so it could not have told anybody it failed.
     */
    await this.adapter.table(this.tableName).insert([
      { id: entity.id, ...(this.toColumns(entity) as Record<string, never>), version: entity.version },
    ]);
    return entity;
  }

  /**
   * Writes only if the stored version still matches, and decides that from the
   * rows the driver reports as changed — never by reading the version back.
   */
  async update(entity: TDomain, expectedVersion: number): Promise<TDomain> {
    const affected = await this.adapter
      .table(this.tableName)
      .where('id', entity.id)
      // The version is the guard, in the WHERE. Re-reading it to decide would
      // be unsound: by then the winner has stored the value the loser expected.
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({
        ...(this.toColumns(entity) as Record<string, never>),
        version: entity.version,
        updated_at: now(),
      });

    if (affected === 0) {
      throw new StaleWriteError(this.resource.name, entity.id, expectedVersion, entity.version);
    }
    return entity;
  }

  /**
   * Handles already in use under a prefix, so a new one can be disambiguated
   * before the insert rather than by catching a unique-constraint failure.
   *
   * Store-wide, matching the base entity's unique index on (store, handle) —
   * narrowing it to a subset would let two records agree on a handle and fail at
   * insert instead of quietly becoming "acme" and "acme-2".
   */
  async takenHandles(prefix: string): Promise<ReadonlySet<string>> {
    const rows = await this.adapter
      .table<{ handle: string }>(this.tableName)
      .select('handle')
      .whereContains('handle', prefix)
      .get();
    // `whereContains` is a containment match, so the prefix is re-checked here
    // rather than trusting a LIKE pattern the adapter owns the shape of.
    return new Set(rows.map((row) => row.handle).filter((handle) => handle.startsWith(prefix)));
  }

  async softDelete(id: string): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('id', id)
      // Already-deleted rows are left alone, so a second delete does not move
      // the timestamp and rewrite when it happened.
      .whereNull('deleted_at')
      .update({ deleted_at: now() });
  }

  /** Rows actually changed. Postgres reports it via RETURNING, MySQL via the driver. */
  protected async runWrite(sql: string, parameters: readonly unknown[]): Promise<number> {
    if (this.dialect.name === 'postgres') {
      const rows = await this.executor.query<{ id: string }>(
        `${sql} RETURNING ${this.q('id')}`,
        parameters,
      );
      return rows.length;
    }

    const writable = this.executor as AffectedRowsExecutor;
    if (typeof writable.execute !== 'function') {
      throw new Error(
        'This executor cannot report affected rows, so optimistic concurrency cannot be enforced.',
      );
    }
    return (await writable.execute(sql, parameters)).affectedRows;
  }
}

/** Parses a JSON column, whether the driver hands back an object or a string. */
export function parseJsonColumn(value: unknown): unknown {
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

/** A JSON column that must be an array, defaulting to empty rather than throwing. */
export function parseJsonArray<T>(value: unknown): T[] {
  const parsed = parseJsonColumn(value);
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}
