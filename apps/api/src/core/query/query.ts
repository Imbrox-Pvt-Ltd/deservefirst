/**
 * Core · query/query.ts
 * The Query Adapter's front door (ADR 0007 / §4.10).
 *
 * `query.table(...)`, `query.graph(...)`, `query.model(...)`, and
 * `query.transaction(...)`. Modules hold one of these and nothing else — no
 * executor, no dialect, no Binder.
 *
 * The part worth reading is `table()`. §4.10 says tenant scope must be
 * **injected** from ambient context rather than remembered by each repository,
 * and that is the difference between a boundary and a convention: a repository
 * that adds `store_id` by habit is one edit away from not adding it. So when a
 * table is store-scoped, this file adds the predicate — every time, without the
 * caller asking, and it refuses outright when there is no store in context.
 *
 * QueryGuard stays exactly where it was. The adapter compiles statements and
 * hands them to the same guarded executor the composition root builds, so the
 * MySQL-interim boundary and the Postgres RLS future both still apply. A
 * builder that reached past it would be R7.
 * Layer: core/query.
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

import type { SqlDialect } from '../list-engine/dialect';
import { getRequestContext } from '../tenant-context';

import { QueryAdapterError, TableQuery, type QueryRunner } from './builder';
import { GraphQuery, type GraphRequest, type GraphResult } from './graph';
import { assertAssignable, type ModelSpec } from './model';
import type { Valued } from './expression';

export interface QueryOptions {
  /**
   * Tables carrying `store_id`, from the module registry — the same list the
   * QueryGuard is built from, passed in rather than re-derived so the two
   * cannot come to disagree about which tables are tenanted.
   */
  readonly storeScopedTables: readonly string[];
  /** Tables carrying `organization_id`. */
  readonly organizationScopedTables?: readonly string[];
}

export class Query {
  private readonly storeScoped: ReadonlySet<string>;
  private readonly organizationScoped: ReadonlySet<string>;

  constructor(
    private readonly runner: QueryRunner,
    private readonly dialect: SqlDialect,
    options: QueryOptions,
  ) {
    this.storeScoped = new Set(options.storeScopedTables.map((name) => name.toLowerCase()));
    this.organizationScoped = new Set(
      (options.organizationScopedTables ?? []).map((name) => name.toLowerCase()),
    );
  }

  /**
   * A fluent query against one table, already scoped to the caller's tenant.
   *
   * `scope: 'none'` exists for the genuinely cross-tenant reads the platform
   * has — resolving which store owns a hostname, an operator's cross-store
   * maintenance — and it is deliberately a word somebody has to type. The
   * QueryGuard still sees the statement either way.
   */
  table<TRow extends Record<string, unknown> = Record<string, unknown>>(
    table: string,
    options: { readonly scope?: 'auto' | 'none'; readonly alias?: string } = {},
  ): TableQuery<TRow> {
    const query = new TableQuery<TRow>(this.runner, this.dialect, table, options.alias);
    if (options.scope === 'none') return query;

    const name = table.toLowerCase();

    if (this.storeScoped.has(name)) {
      query.scopedBy('store_id', this.requireScope('storeId', table));
    } else if (this.organizationScoped.has(name)) {
      query.scopedBy('organization_id', this.requireScope('organizationId', table));
    }

    return query;
  }

  /**
   * The ambient tenant, or a refusal naming the table that wanted it.
   *
   * Not a default and not a silent skip. A store-scoped read with no store in
   * context is a bug in the caller, and the alternative — running it unscoped —
   * is the cross-tenant leak the guard exists to prevent.
   */
  private requireScope(field: 'storeId' | 'organizationId', table: string): string {
    const context = getRequestContext();
    const value = context?.[field];
    if (!value) {
      throw new QueryAdapterError(
        `"${table}" is ${field === 'storeId' ? 'store' : 'organisation'}-scoped, but nothing in ` +
          'this request said which one. Run inside a scoped context, or say `scope: "none"` and mean it.',
      );
    }
    return value as string;
  }

  /**
   * An entity read described by its resource manifest: fields, filters, sort,
   * pagination, soft delete, tenant scope.
   */
  graph<TRow extends Record<string, unknown> = Record<string, unknown>>(
    request: GraphRequest,
  ): Promise<GraphResult<TRow>> {
    return new GraphQuery(this, request).run<TRow>();
  }

  /** A write path with a mass-assignment allow-list. */
  model(spec: ModelSpec): ModelWriter {
    return new ModelWriter(this, spec);
  }

  /**
   * Runs several statements as one unit.
   *
   * Present because §4.10 asks for it and because the alternative — a module
   * opening a driver session — puts dialect knowledge back exactly where this
   * layer removes it. The default runner has no transaction support, so this
   * runs the body against the same runner and says so: a caller relying on
   * rollback must be given a transactional runner, and pretending otherwise
   * would be worse than not offering the method.
   */
  async transaction<T>(body: (tx: Query) => Promise<T>): Promise<T> {
    const transactional = this.runner as QueryRunner & {
      begin?: () => Promise<QueryRunner & { commit(): Promise<void>; rollback(): Promise<void> }>;
    };

    if (typeof transactional.begin !== 'function') {
      /**
       * A loud refusal rather than a quiet non-transaction.
       *
       * Kept for runners that genuinely cannot — a recording double in a test,
       * a future read-only replica. A method that ran the body anyway and
       * simply did not roll back would be worse than no method: the caller
       * would believe in an atomicity that was never there.
       */
      throw new QueryAdapterError(
        'This runner cannot open a transaction, so a multi-statement write cannot be made atomic. ' +
          'Use a claim-style conditional write instead, or supply a transactional runner.',
      );
    }

    const session = await transactional.begin();
    const scoped = new Query(session, this.dialect, {
      storeScopedTables: [...this.storeScoped],
      organizationScopedTables: [...this.organizationScoped],
    });

    try {
      const result = await body(scoped);
      await session.commit();
      return result;
    } catch (error) {
      await session.rollback();
      throw error;
    }
  }

  /** The dialect, for the graph reader. Not for modules. */
  get sqlDialect(): SqlDialect {
    return this.dialect;
  }
}

/**
 * Writes through a model's allow-list.
 *
 * Deliberately thin: it filters, then hands to the fluent builder. The value is
 * that a module cannot reach the builder's `insert`/`update` with an unfiltered
 * request body without saying so.
 */
export class ModelWriter {
  constructor(
    private readonly query: Query,
    private readonly spec: ModelSpec,
  ) {}

  /**
   * Creates a row from caller-supplied attributes plus platform-supplied ones.
   *
   * The two are separate arguments on purpose. `attributes` is whatever came
   * from outside and is filtered; `system` is what the platform decided — the
   * id, the tenant, the timestamps — and is not.
   */
  async create(
    attributes: Readonly<Record<string, Valued>>,
    system: Readonly<Record<string, Valued>> = {},
  ): Promise<number> {
    const accepted = assertAssignable(this.spec, attributes);
    return this.query
      .table(this.spec.table, { scope: 'none' })
      .insert([{ ...accepted, ...system }]);
  }

  /**
   * Updates one row, refusing unless the version is the one that was read.
   *
   * The optimistic-concurrency check is part of the WHERE rather than a
   * re-read, for the reason `SqlAggregateRepository` already documents: by the
   * time a loser re-reads, the winner has stored the value it expected, so a
   * lost update reports success. Returns whether it matched.
   */
  async updateVersioned(
    id: string,
    expectedVersion: number,
    attributes: Readonly<Record<string, Valued>>,
    system: Readonly<Record<string, Valued>> = {},
  ): Promise<boolean> {
    const accepted = assertAssignable(this.spec, attributes);
    const affected = await this.query
      .table(this.spec.table)
      .where('id', id)
      .where('version', expectedVersion)
      .update({ ...accepted, ...system, version: expectedVersion + 1 });

    return affected > 0;
  }
}
