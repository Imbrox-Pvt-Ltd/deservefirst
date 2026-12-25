/**
 * Core · database/mysql-executor.ts
 * MySQL / MariaDB executor. Interim database while Postgres is stood up
 * (ADR 0002) — every statement still runs through the query guard, because
 * without row-level security the guard is the only thing standing between a
 * forgotten predicate and a cross-tenant read.
 * Layer: core/infrastructure.
 */

import type { GuardableExecutor } from '../tenant-context/query-guard';
import { reached } from './database-unavailable';
import { withoutValues } from './failed-statement';
import { againWhenUndone } from './lost-lock';
import { explained, mysqlSecurity } from './mysql-address';
import { goesToThePool } from './second-connection';

/** One connection, checked out of the pool for the length of a transaction. */
export interface MysqlConnection {
  query(sql: string, values?: readonly unknown[]): Promise<[unknown, unknown]>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
}

/** The subset of the mysql2 pool we depend on, so the driver stays swappable. */
export interface MysqlPool {
  query(sql: string, values?: readonly unknown[]): Promise<[unknown, unknown]>;
  end(): Promise<void>;
  /**
   * A dedicated connection. A transaction cannot use the pool's `query`,
   * because that hands out whichever connection is free — so `BEGIN` and the
   * statements that follow would land on different connections and the commit
   * would cover nothing.
   */
  getConnection(): Promise<MysqlConnection>;
  /** Fires for each new physical connection, so per-session state can be set. */
  on(event: 'connection', listener: (connection: { query(sql: string): unknown }) => void): void;
}

export interface MysqlExecutorOptions {
  readonly pool: MysqlPool;
  /** Emitted for every statement so slow-query detection has something to read. */
  readonly onQuery?: (event: { sql: string; durationMs: number; rowCount: number }) => void;
}

/** Result of a write: how many rows the statement actually changed. */
export interface WriteResult {
  readonly affectedRows: number;
}

/**
 * An executor whose statements are one unit of work.
 *
 * Carries `commit` and `rollback` beside the usual pair, so the Query Adapter's
 * `transaction()` can drive it without knowing it is MySQL.
 */
export interface TransactionalExecutor extends GuardableExecutor {
  execute(sql: string, parameters: readonly unknown[]): Promise<WriteResult>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
}

export class MysqlExecutor implements GuardableExecutor {
  constructor(private readonly options: MysqlExecutorOptions) {}

  /**
   * Opens a transaction on ONE connection and returns an executor bound to it.
   *
   * The connection is checked out for the whole unit of work and released by
   * whichever of `commit` or `rollback` ends it — released exactly once, in a
   * `finally`, because a connection leaked on the error path exhausts the pool
   * and the symptom is the whole application hanging rather than one request
   * failing.
   */
  async begin(): Promise<TransactionalExecutor> {
    goesToThePool('BEGIN');
    const connection = await reached(this.options.pool.getConnection());
    try {
      await reached(connection.beginTransaction());
    } catch (error) {
      connection.release();
      throw error;
    }

    let settled = false;
    const finish = async (how: 'commit' | 'rollback'): Promise<void> => {
      if (settled) return;
      settled = true;
      try {
        await reached(connection[how]());
      } finally {
        connection.release();
      }
    };

    return {
      query: async <T = Record<string, unknown>>(
        sql: string,
        parameters: readonly unknown[] = [],
      ): Promise<T[]> => {
        const [rows] = await reached(connection.query(sql, parameters));
        return Array.isArray(rows) ? (rows as T[]) : [];
      },
      execute: async (sql: string, parameters: readonly unknown[] = []): Promise<WriteResult> => {
        const [result] = await reached(connection.query(sql, parameters));
        const header = result as { affectedRows?: number } | undefined;
        return { affectedRows: Number(header?.affectedRows ?? 0) };
      },
      commit: () => finish('commit'),
      rollback: () => finish('rollback'),
    };
  }

  /**
   * Runs a write and reports the affected-row count. Optimistic concurrency
   * depends on this: "did my versioned UPDATE match a row" cannot be answered by
   * re-reading, because by then the winning writer has already stored the value
   * the loser expected to see.
   */
  async execute(sql: string, parameters: readonly unknown[] = []): Promise<WriteResult> {
    goesToThePool(sql);
    // One statement on its own is a whole unit, so it may be sent again.
    const [result] = await againWhenUndone(() => reached(this.options.pool.query(sql, parameters)));
    const header = result as { affectedRows?: number } | undefined;
    return { affectedRows: Number(header?.affectedRows ?? 0) };
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    parameters: readonly unknown[] = [],
  ): Promise<T[]> {
    goesToThePool(sql);
    const startedAt = Date.now();
    const [rows] = await againWhenUndone(() => reached(this.options.pool.query(sql, parameters)));
    const result = Array.isArray(rows) ? (rows as T[]) : [];

    this.options.onQuery?.({
      sql,
      durationMs: Date.now() - startedAt,
      rowCount: result.length,
    });

    return result;
  }
}

/** The most the thread that answers requests keeps open. */
export const API_CONNECTIONS = 10;
/**
 * How long a request waits for a row before it is answered "try again". A request
 * that waits has a connection in its hand, which others are waiting for.
 */
export const API_LOCK_WAIT_SECONDS = 5;
/** And each thread that makes pages: it makes one at a time. */
export const RENDER_THREAD_CONNECTIONS = 3;
/** Every thread also looks up where a store's data is, one short read at a time. */
export const DIRECTORY_CONNECTIONS = 1;

/** The most one API opens. What the database allows has to be more. */
export const mostConnections = (renderThreads: number): number =>
  API_CONNECTIONS + DIRECTORY_CONNECTIONS + renderThreads * (RENDER_THREAD_CONNECTIONS + DIRECTORY_CONNECTIONS);

/**
 * Builds a pool from a connection URL. `namedPlaceholders` stays off: the
 * compiler emits positional `?` and mixing the two silently changes how
 * parameters bind. How the connection is protected is in `mysql-address.ts`.
 */
export async function createMysqlPool(
  url: string,
  connections = API_CONNECTIONS,
  /** The longest a statement waits for a row somebody else holds. The server's own 50 by default. */
  lockWaitSeconds?: number,
): Promise<MysqlPool> {
  // Imported lazily so the Postgres path never pays for the MySQL driver.
  const mysql = (await import('mysql2/promise')) as unknown as {
    createPool(config: Record<string, unknown>): MysqlPool;
  };

  const parsed = new URL(url);
  const pool = mysql.createPool({
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    ...mysqlSecurity(parsed),
    waitForConnections: true,
    // Smaller for a test run only: many suites start an API of their own, and
    // together they would ask one server for more than it has.
    connectionLimit: Math.min(Number(process.env.DF_TEST_DB_CONNECTIONS) || connections, connections),
    // Money is stored as an exact integer string; letting the driver coerce
    // BIGINT to a JS number would silently lose precision above 2^53.
    supportBigNumbers: true,
    bigNumberStrings: true,
    dateStrings: false,
    // Every Date the driver writes is converted to UTC, and every DATETIME it
    // reads is interpreted as UTC. That round-trips correctly on its own — see
    // the session time zone below for the half it does NOT cover.
    timezone: 'Z',
  });

  /**
   * Forces the SERVER's clock into UTC too, per connection.
   *
   * `timezone: 'Z'` only governs values the driver marshals. Columns defaulted
   * to CURRENT_TIMESTAMP are filled in by the server, in the server's local
   * zone — so on any host that is not UTC, `created_at` was written in local
   * time and then read back as though it were UTC. The two kinds of timestamp
   * silently disagreed by the offset, which matters most where they are
   * compared: keyset pagination pages on `created_at` against a cursor the
   * driver supplied, so a non-UTC host skipped or repeated a page's worth of
   * rows at the boundary. Pinning the session makes both halves UTC.
   */
  pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'");
    if (lockWaitSeconds) connection.query(`SET innodb_lock_wait_timeout = ${Math.trunc(lockWaitSeconds)}`);
  });

  // Here, so that the API and every command say it the same way.
  const refuse = (error: unknown): never => {
    throw explained(error, parsed);
  };
  /** A failed statement carries its values. They end here. */
  const guard = (target: Pick<MysqlConnection, 'query'>): void => {
    const { query } = target;
    target.query = (sql, values) =>
      query.call(target, sql, values).catch((error: unknown) => refuse(withoutValues(error, sql)));
  };
  const { getConnection } = pool;
  guard(pool);
  pool.getConnection = async () => {
    const connection = await getConnection.call(pool).catch(refuse);
    guard(connection);
    return connection;
  };

  return pool;
}
