/**
 * Core · dashboard/counting.ts
 * Counting rows for a dashboard card, store-scoped and dialect-correct.
 *
 * Offered as a helper rather than left to each module to hand-roll, because a
 * count that forgets `store_id` or `deleted_at` is a number that looks plausible
 * and is wrong — and on a dashboard nobody checks it against anything.
 * Layer: core.
 */

import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import { Query, type Condition } from '../query';
import { requireStoreContext } from '../tenant-context';

export interface CountOptions {
  /** Extra conditions, as `column` → value. Compared with `=`. */
  readonly where?: Readonly<Record<string, string | number | boolean>>;
  /**
   * For the things equality cannot say — `on_hand <= 0`, `status <> 'archived'`.
   *
   * A `Condition` rather than a string, and that is **B35-002**. It was a raw
   * SQL fragment, and every caller wrote one the only way that worked on the
   * engine they had: `` `status` <> 'archived' `` — MySQL backticks, which are
   * a syntax error on Postgres. Three dashboard cards could not have rendered
   * there at all. The adapter's conditions spell themselves for whichever
   * engine is running, which is the whole reason they exist.
   */
  readonly predicate?: Condition;
}

/**
 * Counts live rows of one table for the active store.
 *
 * Soft-deleted rows are always excluded and the store scope is always applied —
 * neither is a caller's decision, because a dashboard is exactly where a
 * missing tenant filter would go unnoticed.
 */
export function countRows(
  executor: QueryExecutor,
  dialect: SqlDialect,
  table: string,
  options: CountOptions = {},
): () => Promise<number> {
  /**
   * The table is declared scoped here rather than named in a predicate, so the
   * tenant is injected — one fewer thing a dashboard card can forget.
   */
  const query = new Query(executor, dialect, { storeScopedTables: [table] });

  return async () => {
    requireStoreContext(`dashboard.${table}`);

    const counting = query.table(table).whereNull('deleted_at');
    for (const [column, value] of Object.entries(options.where ?? {})) {
      counting.where(column, value);
    }
    if (options.predicate) counting.whereCondition(options.predicate);

    return counting.count();
  };
}
