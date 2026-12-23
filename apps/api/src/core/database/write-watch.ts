/**
 * Core · database/write-watch.ts
 * Says which table was written, once the write is certain.
 *
 * Built around the executor for the reason the query guard is: every statement
 * passes here, so a service nobody has written yet is watched already. A list
 * of events is only as complete as the memory of whoever last added one.
 *
 * A write inside a transaction is told after the commit and not before. Told
 * early, a reader could fetch the old row again and keep it as the new one.
 * Layer: core.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

import type { GuardableExecutor } from '../tenant-context/query-guard';

export interface TableWrite {
  /** Null for a write this file cannot read: assume it touched anything. */
  readonly table: string | null;
  readonly inserts: boolean;
  readonly parameters: readonly unknown[];
}

const WRITE =
  /^\s*(insert\s+(?:ignore\s+)?into|replace\s+into|update|delete\s+from)\s+[`"]?(?:\w+[`"]?\.[`"]?)?(\w+)/i;

export function tableWriteOf(
  sql: string,
  parameters: readonly unknown[] = [],
): TableWrite | null {
  const match = WRITE.exec(sql);
  if (!match) return null;
  return {
    table: (match[2] as string).toLowerCase(),
    inserts: /^insert/i.test(match[1] as string),
    parameters,
  };
}

type Statement = (sql: string, parameters: readonly unknown[]) => Promise<unknown>;

export function watchWrites<T extends GuardableExecutor>(
  executor: T,
  written: (write: TableWrite) => void | Promise<void>,
): T {
  return new Proxy(executor, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;

      if (property === 'execute' || property === 'query') {
        return async (sql: string, parameters: readonly unknown[] = []) => {
          const result = await (value as Statement).call(target, sql, parameters);
          const write =
            tableWriteOf(sql, parameters) ??
            // `execute` only ever writes, so what it ran is a write unread.
            (property === 'execute' ? { table: null, inserts: false, parameters } : null);
          const changed = (result as { affectedRows?: number } | undefined)?.affectedRows !== 0;
          if (write && changed) await written(write);
          return result;
        };
      }

      if (property === 'begin') {
        return async (...args: unknown[]) => {
          const session = await (
            value as (...a: unknown[]) => Promise<GuardableExecutor & { commit(): Promise<void> }>
          ).apply(target, args);
          const pending: TableWrite[] = [];
          return new Proxy(
            watchWrites(session, (write) => void pending.push(write)),
            {
              get(inner, name, self) {
                if (name !== 'commit') return Reflect.get(inner, name, self);
                return async () => {
                  await session.commit();
                  for (const write of pending.splice(0)) await written(write);
                };
              },
            },
          );
        };
      }

      return value.bind(target);
    },
  });
}

/** No id is longer; the rest of a statement's parameters are what somebody wrote. */
const LONGEST_ID = 64;

/**
 * Many writes told as one, for work that saves hundreds of records in a row.
 *
 * Told each time, a store's kept pages would be thrown away with every record,
 * and no page would be kept until the last. They are told when the work ends,
 * also when it fails, once for each table, naming every id any of them named.
 */
export function tellOnce(tell: (write: TableWrite) => void | Promise<void>) {
  const waiting = new AsyncLocalStorage<Map<string, TableWrite>>();
  return {
    told(write: TableWrite): void | Promise<void> {
      const held = waiting.getStore();
      if (!held) return tell(write);
      const key = `${write.table}|${write.inserts}`;
      const ids = write.parameters.filter((value) => typeof value === 'string' && value.length <= LONGEST_ID);
      held.set(key, { ...write, parameters: [...new Set([...(held.get(key)?.parameters ?? []), ...ids])] });
    },
    async once<T>(work: () => Promise<T>): Promise<T> {
      const held = new Map<string, TableWrite>();
      try {
        return await waiting.run(held, work);
      } finally {
        for (const write of held.values()) await tell(write);
      }
    },
  };
}
