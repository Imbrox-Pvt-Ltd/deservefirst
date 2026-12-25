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
import { inTogether } from '../database/joined-work';
import { holdingConnection } from '../database/second-connection';
import { againWhenUndone } from '../database/lost-lock';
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
  /**
   * The tenant to scope to, when there is no ambient one to read.
   *
   * Set only by `forStore`. Absent means "take it from the request context",
   * which is the case for every statement a request produces.
   */
  readonly storeId?: string;
  /** The same, for organisation-scoped work. Set only by `forOrganization`. */
  readonly organizationId?: string;
}

export class Query {
  private readonly storeScoped: ReadonlySet<string>;
  private readonly organizationScoped: ReadonlySet<string>;

  private readonly storeId: string | undefined;
  private readonly organizationId: string | undefined;

  constructor(
    private readonly runner: QueryRunner,
    private readonly dialect: SqlDialect,
    options: QueryOptions,
  ) {
    this.storeScoped = new Set(options.storeScopedTables.map((name) => name.toLowerCase()));
    this.organizationScoped = new Set(
      (options.organizationScopedTables ?? []).map((name) => name.toLowerCase()),
    );
    this.storeId = options.storeId;
    this.organizationId = options.organizationId;
  }

  /**
   * The same adapter, scoped to a store the caller names rather than the one in
   * context.
   *
   * For work that happens OUTSIDE a request, where there is no ambient tenant
   * to read: a job paging through one store's rows, an event subscriber acting
   * on the store named in the envelope. That case is real and recurring —
   * `ListEngine.listForStore` exists for it, and renaming a product from a
   * subscriber is what made storefront redirects need it.
   *
   * It is a named method rather than an argument on `table()` because the two
   * are different claims. `table('x')` says "scope this the normal way";
   * `forStore(id).table('x')` says "I am outside a request and this is the
   * tenant, on my word". The second deserves to be visible at the call site,
   * and the tables it names still get the predicate injected into WHERE **and**
   * into INSERT VALUES — which is the part a hand-written `store_id` column
   * keeps forgetting (B28-003).
   *
   * What it is NOT is a way around scope. An unknown table is still unscoped
   * here exactly as it is anywhere else, and a row naming a different tenant is
   * still refused.
   */
  forStore(storeId: string): Query {
    return new Query(this.runner, this.dialect, {
      storeScopedTables: [...this.storeScoped],
      organizationScopedTables: [...this.organizationScoped],
      storeId,
      organizationId: this.organizationId,
    });
  }

  /**
   * The same, for an ORGANISATION the caller names.
   *
   * Partner-facing services are built per organisation by the composition root
   * — `catalogsFor(organizationId)` — rather than reading one from a request,
   * because a partner's session is not scoped to a store and there is no
   * ambient organisation to take. Symmetric with `forStore` on purpose: the
   * two cases are the same claim about a different boundary, and giving them
   * different shapes would be an invitation to write one of them by hand.
   */
  forOrganization(organizationId: string): Query {
    return new Query(this.runner, this.dialect, {
      storeScopedTables: [...this.storeScoped],
      organizationScopedTables: [...this.organizationScoped],
      storeId: this.storeId,
      organizationId,
    });
  }

  /**
   * A fluent query against one table, already scoped to the caller's tenant.
   *
   * `scope: 'none'` exists for the genuinely cross-tenant reads the platform
   * has — resolving which store owns a hostname, an operator's cross-store
   * maintenance, a login flow that exists before anyone knows who is logging
   * in — and it is deliberately a word somebody has to type. The QueryGuard
   * still sees the statement either way.
   *
   * **A table that is neither declared nor opted out is REFUSED** (B32-002).
   *
   * It used to be treated as unscoped, and that is the hole B31-002 fell
   * through: a repository migrated twelve tables onto the adapter and declared
   * two, so ten reads lost their tenant predicate and looked exactly like ten
   * reads that never needed one. The QueryGuard caught it — every storefront
   * page returned 500 rather than leaking — but the adapter should not have
   * produced those statements, and "the layer below will catch it" is not a
   * design.
   *
   * The asymmetry is the point. Opting out is a word in the source that a
   * reviewer can see and argue with; omission is invisible and reads as
   * correct. So the two now differ: one compiles, the other does not.
   */
  table<TRow extends Record<string, unknown> = Record<string, unknown>>(
    table: string,
    options: { readonly scope?: 'auto' | 'none'; readonly alias?: string } = {},
  ): TableQuery<TRow> {
    const query = new TableQuery<TRow>(this.runner, this.dialect, table, options.alias);
    if (options.scope === 'none') return query;

    const name = table.toLowerCase();

    const scope = this.scopeOf(name);
    if (scope) return query.scopedBy(scope.column, scope.value).joinsScopedBy((joined) => this.scopeOfJoined(joined.toLowerCase()));

    /**
     * Named, with both fixes, because the failure is at construction time and
     * whoever hits it is one line away from either answer — and choosing wrong
     * is a tenant boundary.
     */
    throw new QueryAdapterError(
      `"${table}" is not declared scoped, and this read did not say \`scope: "none"\`. ` +
        'Add it to the adapter\'s scoped-table list if rows belong to one tenant, or pass ' +
        '`scope: "none"` if the table is genuinely platform-wide and say why. Leaving it ' +
        'undeclared used to mean "no tenant predicate", which is how B31-002 shipped.',
    );
  }

  /** What confines a table to its tenant. Null for one that was never declared to have any. */
  private scopeOf(table: string): { readonly column: string; readonly value: string } | null {
    if (this.storeScoped.has(table)) return { column: 'store_id', value: this.requireScope('storeId', table) };
    if (this.organizationScoped.has(table)) {
      return { column: 'organization_id', value: this.requireScope('organizationId', table) };
    }
    return null;
  }

  /**
   * The same for a table joined to another, which may belong to a different
   * boundary: a store's rows, listed for an organisation. With no store to name
   * there, the statement has to name its own, and the QueryGuard sees that it does.
   */
  private scopeOfJoined(table: string): { readonly column: string; readonly value: string } | null {
    const known = this.storeScoped.has(table)
      ? this.storeId ?? getRequestContext()?.storeId
      : this.organizationId ?? getRequestContext()?.organizationId;
    return known ? this.scopeOf(table) : null;
  }

  /**
   * The ambient tenant, or a refusal naming the table that wanted it.
   *
   * Not a default and not a silent skip. A store-scoped read with no store in
   * context is a bug in the caller, and the alternative — running it unscoped —
   * is the cross-tenant leak the guard exists to prevent.
   */
  private requireScope(field: 'storeId' | 'organizationId', table: string): string {
    // A named tenant wins over the ambient context, for whichever boundary
    // was named. Neither one reaches across to the other.
    if (field === 'storeId' && this.storeId !== undefined) return this.storeId;
    if (field === 'organizationId' && this.organizationId !== undefined) {
      return this.organizationId;
    }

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
   *
   * The body may run more than once: when the database undoes it to settle a
   * deadlock, it is begun again. So nothing in it may reach past `tx`. An email,
   * a webhook, a file or a cache waits for what this returns.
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

    const open = async () => {
      const session = await transactional.begin!();
      const scoped = new Query(session, this.dialect, {
        storeScopedTables: [...this.storeScoped],
        organizationScopedTables: [...this.organizationScoped],
        // Carried through: a transaction opened by a job belongs to the job's
        // store, not to an ambient context the job does not have.
        storeId: this.storeId,
        organizationId: this.organizationId,
      });
      try {
        return { session, result: await holdingConnection(() => body(scoped)) };
      } catch (error) {
        await session.rollback();
        throw error;
      }
    };

    // The commit is outside what is repeated: after it, the work may be done.
    const { session, result } = await againWhenUndone(open);
    try {
      await session.commit();
      return result;
    } catch (error) {
      await session.rollback();
      throw error;
    }
  }

  /**
   * The same, joined by every repository called inside it.
   *
   * For work that is written by more than one of them. The rules of
   * `transaction` hold: the body may run again, and reaches nothing but the
   * database.
   */
  together<T>(body: (tx: Query) => Promise<T>): Promise<T> {
    return this.transaction((tx) => inTogether(tx.runner, () => body(tx)));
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
