/**
 * Core · database/database-unavailable.ts
 * The database cannot serve this just now, as opposed to refusing a statement.
 *
 * Nothing is wrong with the request, and the same one works in a moment. So it
 * carries 503 and not 500: a search engine told 500 for long drops the page,
 * and the admin repeats a read by itself when it is told to wait.
 * Layer: core/infrastructure.
 */

const UNREACHABLE: ReadonlySet<unknown> = new Set([
  'ER_CON_COUNT_ERROR',
  'ER_TOO_MANY_USER_CONNECTIONS',
  'ER_USER_LIMIT_REACHED',
  'ER_SERVER_SHUTDOWN',
  'PROTOCOL_CONNECTION_LOST',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENOTFOUND',
  // Somebody else held the row for longer than a statement may wait.
  'ER_LOCK_WAIT_TIMEOUT',
]);

export class DatabaseUnavailableError extends Error {
  override readonly name = 'DatabaseUnavailableError';
  readonly status = 503;

  constructor(override readonly cause: unknown) {
    super(`The database cannot serve this just now: ${(cause as { message?: string })?.message ?? 'no reason given'}`);
  }
}

/** By name: an error that comes from a render thread has kept nothing else. */
export const isDatabaseUnavailable = (error: unknown): boolean =>
  (error as { name?: unknown } | null)?.name === 'DatabaseUnavailableError';

/** What the driver answered, or that it could not ask. */
export async function reached<T>(asked: Promise<T>): Promise<T> {
  try {
    return await asked;
  } catch (error) {
    throw UNREACHABLE.has((error as { code?: unknown } | null)?.code) ? new DatabaseUnavailableError(error) : error;
  }
}
