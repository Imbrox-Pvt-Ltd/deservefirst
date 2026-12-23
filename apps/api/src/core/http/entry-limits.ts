/**
 * Core · http/entry-limits.ts
 * Refuses a text that is too long before anything has read it.
 *
 * The transport asks here once for every request, so no route has to remember
 * to and none can forget. The lengths are the shared table in the contracts.
 * Layer: core/http.
 */

import { tooLongIn, tooLongReason } from '@deservefirst/contracts';

const refuse = (status: number, message: string, more: Record<string, unknown>) =>
  Object.assign(new Error(message), { status, code: 'validation_failed', ...more });

export function assertTextFits(body: unknown): void {
  // A file that is still arriving is counted by whoever reads it.
  if (body === null || typeof body !== 'object' || Symbol.asyncIterator in body) return;
  const found = tooLongIn(body);
  if (found === null) return;
  if (found === 'too-deep') {
    throw refuse(422, 'That is nested deeper than anything here reads.', { reason: 'error.requestTooLarge' });
  }
  throw refuse(422, `That is longer than ${found.max} ${found.unit}.`, {
    pointer: found.field,
    ...tooLongReason(found),
  });
}
