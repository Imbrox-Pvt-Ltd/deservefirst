/**
 * Storefront · domain/storefront-access.ts
 * Whether a store is open to everybody, and the proof a visitor carries once
 * they have typed its password.
 *
 * Read on every request and never remembered between two, so opening or
 * closing a store is true on the very next one in every process.
 *
 * The proof is a signature over the store, an expiry and the stored password
 * hash. A hash has a new salt each time a password is set, so changing the
 * password, even to the same one, ends every visit begun with the old one.
 * Layer: domain (pure).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

import { cookieValue } from './request-session';

export type StorefrontAccessState = 'private' | 'open';

export interface StorefrontAccess {
  readonly state: StorefrontAccessState;
  /** Null when none is set: then nobody can enter, only follow a preview link. */
  readonly passwordHash: string | null;
  /** Plain text, shown on the password page. */
  readonly message: string | null;
  /** Counts saves, so two editors do not overwrite each other. 0 is never saved. */
  readonly version: number;
}

/** A store nothing was ever recorded for. Private, because the other guess publishes. */
export const NEVER_OPENED: StorefrontAccess = {
  state: 'private',
  passwordHash: null,
  message: null,
  version: 0,
};

export const STORE_PASSWORD_MIN = 6;
export const STORE_PASSWORD_MAX = 100;
export const VISITOR_MESSAGE_MAX = 1000;

/** `__Host-` for the reason `REQUEST_COOKIE` gives: no other store can write it. */
const VISITOR_COOKIE = '__Host-df_visitor';
const VISITOR_COOKIE_INSECURE = 'df_visitor';

export const VISIT_SECONDS = 60 * 60 * 24 * 14;

function signature(secret: string, storeId: string, passwordHash: string, expires: string): string {
  return createHmac('sha256', secret)
    .update(`storefront-visit\n${storeId}\n${passwordHash}\n${expires}`)
    .digest('hex');
}

/** The `Set-Cookie` that lets this browser into this store. */
export function visitCookie(
  secret: string,
  storeId: string,
  passwordHash: string,
  secure: boolean,
  now: Date = new Date(),
): string {
  const expires = (Math.floor(now.getTime() / 1000) + VISIT_SECONDS).toString(36);
  const value = `${expires}.${signature(secret, storeId, passwordHash, expires)}`;
  return [
    `${secure ? VISITOR_COOKIE : VISITOR_COOKIE_INSECURE}=${value}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${VISIT_SECONDS}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/** Whether these cookies let their holder into this store, as it is now. */
export function mayVisit(
  secret: string,
  storeId: string,
  access: StorefrontAccess,
  cookies: string | null | undefined,
  secure: boolean,
  now: Date = new Date(),
): boolean {
  if (access.passwordHash === null) return false;
  // Only the name this scheme uses: over HTTPS the bare name is one another
  // host of the same domain could have written.
  const value = cookieValue(cookies, secure ? VISITOR_COOKIE : VISITOR_COOKIE_INSECURE);
  const match = /^([0-9a-z]{1,9})\.([0-9a-f]{64})$/.exec(value ?? '');
  if (!match) return false;
  const [, expires, given] = match as unknown as [string, string, string];

  const expected = signature(secret, storeId, access.passwordHash, expires);
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return false;
  return parseInt(expires, 36) * 1000 > now.getTime();
}

/**
 * Addresses a program reads rather than a person: feeds, sitemaps and the
 * endpoints a theme's script fetches. A private store answers them 404, so
 * nothing takes a page of HTML for the document it asked for. Decided from the
 * path alone, so the answer never says what exists.
 */
export function isMachinePath(path: string): boolean {
  return (
    /\.(atom|xml|json|js|rss|txt|ico)$/i.test(path) ||
    /^\/(search\/suggest|recommendations\/|variants\/)/.test(path)
  );
}

/** Whether a rendered password page gives a visitor anywhere to type it. */
export function asksForPassword(html: string): boolean {
  // Tag by tag, and only as far as one ends: a theme wrote this page.
  // slow-pattern: there is no text after the last `>`.
  const tags = html.slice(0, html.lastIndexOf('>') + 1).matchAll(/<input\b[^>]*>/gi);
  for (const [tag] of tags) {
    if (/\bname\s*=\s*["']?password["'\s/>]/i.test(tag)) return true;
  }
  return false;
}
