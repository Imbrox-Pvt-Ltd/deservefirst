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
