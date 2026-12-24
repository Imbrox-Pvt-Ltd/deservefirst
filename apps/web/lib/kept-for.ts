/**
 * Web · lib/kept-for.ts
 * Whom a kept answer is for: a person the API has just confirmed, in this
 * session, in this store, with the rights they have now.
 *
 * Asked each time. Once the session has ended or a right was taken away, a kept
 * answer is no longer theirs, and the API judges the request anew. A right
 * gained changes nothing: opening a first store gives several.
 * Layer: web/lib (server only).
 */

import { createHash } from 'node:crypto';

import type { SessionSummary } from './stores';

export interface KeptFor {
  /** The limits count by this. */
  readonly person: string;
  /** The session and the store the page was opened for: part of every key. */
  readonly place: string;
  readonly storeId: string | null;
  readonly permissions: readonly string[];
}

export const digest = (...parts: readonly unknown[]): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('base64url');

export function keptFor(
  session: Pick<SessionSummary, 'userId' | 'storeId' | 'permissions'>,
  token: string,
  openedStore: string,
): KeptFor {
  return {
    person: session.userId,
    place: digest(token, openedStore),
    storeId: session.storeId,
    permissions: session.permissions,
  };
}

/** Whether what was kept for `then` may still be given to the same person `now`. */
export function stillFor(then: KeptFor, now: KeptFor): boolean {
  const holds = new Set(now.permissions);
  return (then.storeId === null || then.storeId === now.storeId) && then.permissions.every((key) => holds.has(key));
}
