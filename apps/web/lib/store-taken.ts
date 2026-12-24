/**
 * Web · lib/store-taken.ts
 * "Another store is open" was said while this request was being answered.
 *
 * The store can be switched in another tab after the session was read and before
 * the page has read the rest. Pages meet that refusal in many ways: they draw it,
 * hand it on inside a screen of their own, or leave a part out. So the API client
 * notes it here, once, and `keepOpen` asks.
 *
 * The note hangs on the request's own headers, which are one object for one
 * request and never shared by two. Outside a request there is nothing to note.
 * Layer: web/lib (server).
 */

import { headers } from 'next/headers';

/** The API's refusal to a page of a store that is no longer the open one. */
export const OTHER_STORE = 'error.otherStore';

export const isOtherStore = (error: unknown): boolean =>
  (error as { reason?: unknown } | null | undefined)?.reason === OTHER_STORE;

const taken = new WeakSet<object>();
const request = (): Promise<object | null> => Promise.resolve().then(headers).catch(() => null);

export async function noteStoreTaken(): Promise<void> {
  const asked = await request();
  if (asked) taken.add(asked);
}

export async function wasStoreTaken(): Promise<boolean> {
  const asked = await request();
  return asked !== null && taken.has(asked);
}
