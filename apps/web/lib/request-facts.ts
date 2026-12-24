/**
 * Web · lib/request-facts.ts
 * What every call to the API says about the request it is made for.
 *
 * Sent by the shared call paths, so no screen or action can forget one:
 * - the visitor's address, or every sign-in limit counts this server as one
 *   person. `instrumentation.ts` has already made sure it is the real one;
 * - the visitor's browser, or every line in their list of devices is this server;
 * - the store the page was opened for. A session holds one store, and opening
 *   another in a second tab moves it for both. The API refuses a mismatch.
 *
 * The store is the address of the page, which `middleware.ts` writes, and not
 * an action's own argument: some actions have none.
 * Layer: web/lib.
 */

import { headers } from 'next/headers';

import { ONCE_HEADER } from './once-id';

/** What this press of a button is known by; the browser's own copy of it says the same. */
export const onceId = async (): Promise<string | null> => (await current())?.get(ONCE_HEADER) ?? null;

const current = async (): Promise<Headers | null> => {
  try {
    return await headers();
  } catch {
    return null; // Not in a request: a build.
  }
};

export async function visitorHeaders(): Promise<Record<string, string>> {
  const from = await current();
  const address = from?.get('x-forwarded-for');
  const browser = from?.get('user-agent');
  return { ...(address ? { 'x-forwarded-for': address } : {}), ...(browser ? { 'user-agent': browser } : {}) };
}

/** Asked to find out who is here, before anybody can know the store is wrong. */
const ABOUT_THE_PERSON = new Set(['/auth/session', '/auth/me']);

export async function openedStoreHeaders(apiPath: string): Promise<Record<string, string>> {
  if (ABOUT_THE_PERSON.has(apiPath)) return {};
  const store = /^\/store\/([^/?#]+)/.exec((await current())?.get('x-df-path') ?? '')?.[1];
  return store ? { 'x-store-handle': decodeURIComponent(store) } : {};
}
