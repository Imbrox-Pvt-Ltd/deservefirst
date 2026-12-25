/**
 * Core · database/second-connection.ts
 * Finds work that asks the pool for a second connection while its transaction
 * holds the first.
 *
 * Alone it goes unnoticed. With as many of them waiting for one row as the pool
 * has connections, nobody gets the second one, whoever holds the row included,
 * and every other store waits with them. So everything a transaction reads, it
 * reads through `tx`, or inside `Query.together`, which leads there by itself.
 *
 * It is written to the log. With DF_SECOND_CONNECTION=refuse, as every API of
 * the test suites has, the statement is refused instead.
 * Layer: core/infrastructure.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

const held = new AsyncLocalStorage<{ holding: boolean }>();

/** Runs the body of a transaction. What it leaves running afterwards holds nothing. */
export async function holdingConnection<T>(body: () => Promise<T>): Promise<T> {
  const mark = { holding: true };
  try {
    return await held.run(mark, body);
  } finally {
    mark.holding = false;
  }
}

export class SecondConnectionError extends Error {
  override readonly name = 'SecondConnectionError';
}

/** Called for every statement that goes to the pool and not to a transaction. */
export function goesToThePool(sql: string): void {
  if (!held.getStore()?.holding) return;
  const error = new SecondConnectionError(
    `Inside a transaction, this asked for a second connection: ${sql.slice(0, 160)}`,
  );
  if (process.env.DF_SECOND_CONNECTION === 'refuse') throw error;
  console.error('[database]', error);
}
