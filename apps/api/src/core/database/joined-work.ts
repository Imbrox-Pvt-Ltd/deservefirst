/**
 * Core · database/joined-work.ts
 * One transaction that everything called inside it takes part in.
 *
 * `Query.transaction` hands its body a `tx`, and only what is written through
 * `tx` is undone with it. A record and its index are written by repositories
 * that each hold the executor themselves, so theirs would be separate writes.
 * Inside `Query.together`, the executor they hold leads to the transaction.
 *
 * Whatever is still running after it ends goes to the database directly again:
 * its connection has been handed to somebody else by then.
 * Layer: core/infrastructure.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

type Run = (sql: string, parameters: readonly unknown[]) => Promise<unknown>;

export interface JoinedSession {
  readonly query: Run;
  readonly execute?: Run;
}

interface Together {
  readonly session: JoinedSession;
  ended: boolean;
  /** Something inside asked for its part to be undone, and a part cannot be. */
  undone: boolean;
}

const current = new AsyncLocalStorage<Together>();

const open = (): Together | null => {
  const together = current.getStore();
  return together && !together.ended ? together : null;
};

export async function inTogether<T>(session: JoinedSession, body: () => Promise<T>): Promise<T> {
  const together: Together = { session, ended: false, undone: false };
  try {
    const result = await current.run(together, body);
    if (together.undone) throw new Error('Part of this work was undone, so none of it may be kept.');
    return result;
  } finally {
    together.ended = true;
  }
}

/** The executor every repository is given. Outermost, so nothing goes round it. */
export function joinable<T extends object>(executor: T): T {
  return new Proxy(executor, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof value !== 'function') return value;

      if (property === 'query' || property === 'execute') {
        return (sql: string, parameters: readonly unknown[] = []) => {
          const together = open();
          const run = together?.session[property];
          return run ? run.call(together.session, sql, parameters) : value.call(target, sql, parameters);
        };
      }
      if (property === 'begin') {
        return async (...args: unknown[]) => {
          const together = open();
          if (!together) return value.apply(target, args);
          const { session } = together;
          return {
            query: (sql: string, parameters: readonly unknown[]) => session.query(sql, parameters),
            execute: (sql: string, parameters: readonly unknown[]) => session.execute!(sql, parameters),
            commit: async () => {},
            rollback: async () => {
              together.undone = true;
            },
          };
        };
      }
      return value.bind(target);
    },
  });
}
