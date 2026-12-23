/**
 * Core · tenant-context/query-guard.ts
 * The compensating control for databases without row-level security.
 *
 * On Postgres the tenant boundary is enforced by RLS policies: even a query that
 * forgets `store_id` returns nothing. MySQL has no equivalent, so on that
 * dialect a forgotten predicate silently returns every tenant's rows — the exact
 * failure this platform is built to make impossible.
 *
 * This guard inspects every statement before it executes and refuses any that
 * touches a store-scoped table without a store predicate. It fails CLOSED: a
 * statement it cannot prove safe is rejected, not allowed. That is deliberate —
 * a false positive is a loud developer error, a false negative is a data breach.
 *
 * It is not a substitute for RLS and does not pretend to be. See docs/adr/0002.
 * Layer: core.
 */

import { getRequestContext } from './request-context.store';
import { tableReferences } from './table-references';

export class UnscopedQueryError extends Error {
  readonly status = 500;
  constructor(
    readonly table: string,
    readonly sql: string,
  ) {
    super(
      `Refusing to run a query against store-scoped table "${table}" without a store predicate. ` +
        'Without row-level security this would read across tenants. ' +
        `Statement: ${sql.slice(0, 200)}`,
    );
    this.name = 'UnscopedQueryError';
    // Deep enough to reach whoever asked, below the layers of the query itself.
    const usual = Error.stackTraceLimit;
    Error.stackTraceLimit = 40;
    Error.captureStackTrace(this);
    Error.stackTraceLimit = usual;
  }
}

/** Statements that only ever touch platform-owned data. */
const PLATFORM_STATEMENT = /^\s*(SET|SHOW|BEGIN|COMMIT|ROLLBACK|EXPLAIN|SELECT\s+1\b|SELECT\s+VERSION|SELECT\s+DATABASE)/i;

const TABLE_REFERENCE = /\b(?:FROM|JOIN|UPDATE|INTO)\s+([a-z_][a-z0-9_]*)/gi;

/** Distinct statements whose judgement is kept. */
const JUDGED = 2_000;

export interface QueryGuardOptions {
  /** Tables that carry `store_id`, collected from the module registry. */
  readonly storeScopedTables: readonly string[];
  /**
   * When the dialect enforces RLS the guard still runs, but only reports rather
   * than throwing — the database is already the backstop, and a noisy false
   * positive there would block correct code for no safety gain.
   */
  readonly enforce: boolean;
  /**
   * Whether EVERY store-scoped table of a statement must be confined, and not
   * just one: `refuse` throws, `report` runs it and says so.
   *
   * Refusing is the default, so that tests and development are held to it. A
   * running installation reports, because a statement this reads wrongly would
   * take a page away from every store.
   */
  readonly everyTable?: 'refuse' | 'report';
  /** `refused` is false for a statement that ran all the same. */
  readonly onViolation?: (error: UnscopedQueryError, refused: boolean) => void;
}

/**
 * The guard an installation runs with.
 *
 * A statement that names no store is refused everywhere. One that names a store
 * and forgets a table is refused on a developer's machine, and in production
 * runs and is reported.
 */
export function guardFor(options: {
  readonly production: boolean;
  readonly dialect: { readonly enforcesRowLevelSecurity: boolean };
  readonly storeScopedTables: readonly string[];
  readonly onViolation?: QueryGuardOptions['onViolation'];
}): QueryGuard {
  return new QueryGuard({
    storeScopedTables: options.storeScopedTables,
    enforce: !options.dialect.enforcesRowLevelSecurity,
    everyTable: options.production ? 'report' : 'refuse',
    onViolation: options.onViolation,
  });
}

export class QueryGuard {
  private readonly scoped: ReadonlySet<string>;

  constructor(private readonly options: QueryGuardOptions) {
    this.scoped = new Set(options.storeScopedTables.map((table) => table.toLowerCase()));
  }

  /**
   * Throws when `sql` touches a store-scoped table without constraining
   * `store_id`. Called by the executor for every statement.
   */
  assertScoped(sql: string): void {
    if (PLATFORM_STATEMENT.test(sql)) return;

    const touched = this.storeScopedTablesIn(sql);
    if (touched.length === 0) return;

    // A platform-scoped context (no store) may legitimately run cross-store
    // maintenance, but only when it says so explicitly rather than by omission.
    const context = getRequestContext();
    if (context && context.storeId === null && context.accessType === 'platform') return;

    if (this.hasStorePredicate(sql)) {
      this.assertEveryTable(sql);
      return;
    }

    const error = new UnscopedQueryError(touched[0] ?? 'unknown', sql);
    this.options.onViolation?.(error, this.options.enforce);
    if (this.options.enforce) throw error;
  }

  /** Each statement once: a page asks the same ones all day. */
  private readonly judged = new Map<string, string | null>();

  /**
   * Refuses a statement in which one table is confined to a store and another
   * one is not.
   *
   * A subquery's condition was once written with the outer table's name. The
   * statement had its `store_id`, twice, and the inner table had none.
   */
  private assertEveryTable(sql: string): void {
    if (/^\s*INSERT\b/i.test(sql)) return;
    let loose = this.judged.get(sql);
    const known = loose !== undefined;
    if (loose === undefined) {
      loose = tableReferences(sql).find(({ table, confined }) => !confined && this.scoped.has(table))?.table ?? null;
      if (this.judged.size >= JUDGED) this.judged.clear();
      this.judged.set(sql, loose);
    }
    if (loose === null) return;
    const error = new UnscopedQueryError(loose, sql);
    const refused = this.options.enforce && this.options.everyTable !== 'report';
    if (!known) this.options.onViolation?.(error, refused);
    if (refused) throw error;
  }

  private storeScopedTablesIn(sql: string): string[] {
    const found: string[] = [];
    for (const match of sql.replace(/[`"\[\]]/g, '').matchAll(TABLE_REFERENCE)) {
      const table = match[1]?.toLowerCase();
      if (table && this.scoped.has(table)) found.push(table);
    }
    return found;
  }

  /**
   * Looks for `store_id` used as a constraint. INSERT is treated as scoped when
   * the column list names `store_id`, since that is how the value is supplied.
   *
   * Identifiers are stripped of quoting first. The compiler emits `` `store_id` ``
   * on MySQL and `"store_id"` on Postgres, and an earlier version of this check
   * matched neither — it refused a correctly scoped query. Failing closed made
   * that a loud 500 rather than a silent leak, which is the behaviour we want,
   * but the pattern still has to be right.
   */
  private hasStorePredicate(sql: string): boolean {
    const unquoted = sql.replace(/[`"\[\]]/g, '');

    if (/^\s*INSERT\b/i.test(unquoted)) {
      // The keyword, not a column of that name. Unquoting first made the two the
      // same, so no metaobject entry could be created: its column is `values`.
      const valuesAt = sql.search(/(?<![`"[])\bVALUES\b/i);
      return /\bstore_id\b/i.test(valuesAt === -1 ? unquoted : sql.slice(0, valuesAt));
    }

    const whereIndex = unquoted.search(/\bWHERE\b/i);
    if (whereIndex === -1) return false;
    return /\bstore_id\b\s*(=|IN\b)/i.test(unquoted.slice(whereIndex));
  }
}

/**
 * Wraps an executor so every statement passes the guard. Applying it at the
 * executor rather than in each repository is what makes the control structural:
 * there is no way to issue a query that skips it.
 */
export interface GuardableExecutor {
  query<T = Record<string, unknown>>(sql: string, parameters: readonly unknown[]): Promise<T[]>;
}

/**
 * A Proxy, not an object spread. Spreading copies only own enumerable
 * properties, so every prototype method other than the one being replaced is
 * silently dropped — which is exactly what happened to `execute()`, taking
 * optimistic concurrency with it and surfacing as a 500 rather than a conflict.
 * A Proxy intercepts `query` and forwards everything else untouched, so the
 * wrapper cannot narrow the interface it wraps.
 */
export function guardExecutor<T extends GuardableExecutor>(executor: T, guard: QueryGuard): T {
  return new Proxy(executor, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);

      if (property === 'query' && typeof value === 'function') {
        return async (sql: string, parameters: readonly unknown[] = []) => {
          guard.assertScoped(sql);
          return (value as GuardableExecutor['query']).call(target, sql, parameters);
        };
      }

      // Guard writes too: `execute` runs UPDATE and DELETE statements, which is
      // precisely where a forgotten predicate does the most damage.
      if (property === 'execute' && typeof value === 'function') {
        return async (sql: string, parameters: readonly unknown[] = []) => {
          guard.assertScoped(sql);
          return (value as (sql: string, parameters: readonly unknown[]) => unknown).call(
            target,
            sql,
            parameters,
          );
        };
      }

      /**
       * A transaction's session is guarded too, or it is a hole.
       *
       * `begin()` hands back a NEW executor bound to one connection. Without
       * this branch it would fall through to the pass-through below and arrive
       * unwrapped — so every statement inside a transaction would skip the
       * tenant check, and a transaction is exactly where the multi-statement
       * money writes live. The proxy that exists to make bypassing impossible
       * would have shipped the one way to bypass it (R7).
       */
      if (property === 'begin' && typeof value === 'function') {
        return async (...args: unknown[]) => {
          const session = await (value as (...a: unknown[]) => Promise<GuardableExecutor>).apply(
            target,
            args,
          );
          return guardExecutor(session, guard);
        };
      }

      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
