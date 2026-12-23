/**
 * Storefront · domain/preview-token.ts
 * Proof that whoever asks to see an unpublished theme was given the link.
 *
 * A storefront is anonymous and on another host, so the admin's session cannot
 * speak for the visitor. The link carries a signature over the store, the theme
 * and an expiry instead: a theme id alone shows nothing, and a link stops
 * working by itself.
 * Layer: domain (pure).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Long enough for a day's work or a colleague's opinion. */
export const PREVIEW_LIFETIME_MS = 12 * 60 * 60 * 1000;

function signature(secret: string, storeId: string, themeId: string, expires: string): string {
  // The purpose is part of what is signed: no other use of this secret can
  // produce a string that passes here.
  return createHmac('sha256', secret)
    .update(`theme-preview\n${storeId}\n${themeId}\n${expires}`)
    .digest('hex')
    .slice(0, 40);
}

export function signPreview(
  secret: string,
  storeId: string,
  themeId: string,
  now: Date = new Date(),
): string {
  const expires = Math.floor((now.getTime() + PREVIEW_LIFETIME_MS) / 1000).toString(36);
  return `${themeId}.${expires}.${signature(secret, storeId, themeId, expires)}`;
}

/** The theme a token opens in this store, or null. Text after the signature is ignored. */
export function openPreview(
  secret: string,
  storeId: string,
  token: string | null | undefined,
  now: Date = new Date(),
): { readonly themeId: string } | null {
  const match = /^([A-Za-z0-9_-]{1,64})\.([0-9a-z]{1,10})\.([0-9a-f]{40})(?:\.|$)/.exec(token ?? '');
  if (!match) return null;
  const [, themeId, expires, given] = match as unknown as [string, string, string, string];

  const expected = signature(secret, storeId, themeId, expires);
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  return parseInt(expires, 36) * 1000 > now.getTime() ? { themeId } : null;
}
