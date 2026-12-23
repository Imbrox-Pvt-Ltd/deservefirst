/**
 * Core · http/error-status.ts
 * The status an error asks to be answered with.
 *
 * Our own refusals say `status`. The web framework's say `statusCode`, and its
 * refusal of a content type it cannot read was answered as our failure: a 500
 * for a caller who only had to change a header. Only its 4xx are believed, and
 * only by its own code, so a library underneath cannot choose our answer.
 * Layer: core.
 */
export function errorStatusOf(error: unknown): number {
  const { status, statusCode, code } = (error ?? {}) as Record<string, unknown>;
  if (typeof status === 'number') return status;
  const theirs = typeof code === 'string' && code.startsWith('FST_') && typeof statusCode === 'number';
  return theirs && statusCode >= 400 && statusCode < 500 ? statusCode : 500;
}

/**
 * Longer than its column. Each field ought to say its own limit first, and this
 * is for the one that did not: it is the caller's text, and not a fault of ours.
 */
export const isTooLongToStore = (error: unknown): boolean =>
  ['ER_DATA_TOO_LONG', '22001'].includes(String((error as { code?: unknown } | null)?.code));
