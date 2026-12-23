/**
 * Core · database/lost-lock.ts
 * Work the database undid because two people wanted the same rows at once.
 *
 * In a deadlock the database picks one side, takes back all it did and tells it
 * to start again. Nothing is wrong with the request, so it is started again
 * here, and nobody learns of it. A few times only, with an uneven pause so the
 * same two do not meet again; after that it is a busy database, a 503.
 *
 * A lock not given in time is not tried again: that wait was long already.
 * Layer: core/infrastructure.
 */

import { DatabaseUnavailableError } from './database-unavailable';

const UNDONE: ReadonlySet<unknown> = new Set([
  'ER_LOCK_DEADLOCK',
  // MariaDB: a row changed after this transaction first looked.
  'ER_CHECKREAD',
  // The same two, as Postgres names them.
  '40P01',
  '40001',
]);
const ATTEMPTS = 6;
const PAUSE_MS = 10;

export const wasUndone = (error: unknown): boolean =>
  UNDONE.has((error as { code?: unknown } | null)?.code);

/** `work` must leave nothing behind when it fails, for it may run again. */
export async function againWhenUndone<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (!wasUndone(error)) throw error;
      if (attempt === ATTEMPTS) throw new DatabaseUnavailableError(error);
      await new Promise((resolve) => setTimeout(resolve, Math.random() * PAUSE_MS * 2 ** attempt));
    }
  }
}
