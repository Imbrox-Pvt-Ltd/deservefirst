/**
 * Core · http/request-id.ts
 * The name a request goes by in our answers and logs.
 *
 * A caller may bring its own, so that one name follows a request through
 * several systems. It is repeated in answers and written to logs, so it is
 * taken only when it is a plain word: no markup, no line breaks, no length.
 * Layer: core/http.
 */

import { randomUUID } from 'node:crypto';

/** What generators make: a UUID, a trace id, a ULID, `req-17`. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

/** The caller's own name when it is plain, otherwise one of ours. */
export function requestIdFrom(sent: unknown, own?: string): string {
  return typeof sent === 'string' && PLAIN.test(sent) ? sent : own || randomUUID();
}
