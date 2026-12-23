/**
 * Storefront · domain/content-preview.ts
 * Proof that whoever asks to see an unpublished page or post was given the link.
 *
 * A storefront is anonymous and on another host, so the admin's session cannot
 * speak for the visitor. The link carries a signature over the store, the kind
 * of record, the record and an expiry. A record's id alone shows nothing, a
 * link for one record opens no other, and it stops working by itself.
 * Layer: domain (pure).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Long enough to read the page and ask one colleague; a new link is one click. */
export const CONTENT_PREVIEW_LIFETIME_MS = 60 * 60 * 1000;

/** The query parameter the storefront reads the proof from. */
export const CONTENT_PREVIEW_PARAM = 'content_preview';

export type PreviewableContent = 'page' | 'article' | 'entry';

export interface ContentPreviewSubject {
  readonly storeId: string;
  readonly kind: PreviewableContent;
  readonly id: string;
}

function signature(secret: string, subject: ContentPreviewSubject, expires: string): string {
  // The purpose is part of what is signed: no other use of this secret can
  // produce a string that passes here.
  return createHmac('sha256', secret)
    .update(`content-preview\n${subject.storeId}\n${subject.kind}\n${subject.id}\n${expires}`)
    .digest('hex');
}

export function signContentPreview(
  secret: string,
  subject: ContentPreviewSubject,
  now: Date = new Date(),
): { readonly token: string; readonly expiresAt: Date } {
  const seconds = Math.floor((now.getTime() + CONTENT_PREVIEW_LIFETIME_MS) / 1000);
  const expires = seconds.toString(36);
  return {
    token: `${subject.kind}.${subject.id}.${expires}.${signature(secret, subject, expires)}`,
    expiresAt: new Date(seconds * 1000),
  };
}

/** What a token opens in THIS store, or null when it opens nothing. */
export function openContentPreview(
  secret: string,
  storeId: string,
  token: string,
  now: Date = new Date(),
): { readonly kind: PreviewableContent; readonly id: string } | null {
  const match = /^(page|article|entry)\.([A-Za-z0-9_-]{1,64})\.([0-9a-z]{1,9})\.([0-9a-f]{64})$/.exec(token);
  if (!match) return null;
  const [, kind, id, expires, given] = match as unknown as [
    string, PreviewableContent, string, string, string,
  ];

  const expected = signature(secret, { storeId, kind, id }, expires);
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  return parseInt(expires, 36) * 1000 > now.getTime() ? { kind, id } : null;
}
