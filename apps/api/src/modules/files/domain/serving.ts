/**
 * Files · domain/serving.ts
 * The headers one stored file is served with.
 *
 * Uploaded bytes answer on a platform origin, so the headers are what stop them
 * being anything but bytes: `nosniff` holds the browser to the stated type, the
 * policy forbids script even in a document that somehow carries one, and what
 * a browser has no viewer for is a download.
 *
 * Cached for a year only when the address names these exact bytes. A file can
 * be replaced under the address a post already embeds, so an address without
 * the current version is revalidated instead — a few bytes of `304`, against a
 * reader keeping last year's picture. Layer: domain.
 */

import { createHash } from 'node:crypto';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'public, max-age=60, stale-while-revalidate=600';

/** How much of the hash an address carries. */
export const VERSION_LENGTH = 16;

/** Names one exact set of bytes; short, because it travels in every address. */
export function versionOf(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex').slice(0, VERSION_LENGTH);
}

const INLINE = /^(?:image|video|audio)\/|^application\/pdf$|^text\/(?:plain|csv)/;

export interface ServingInput {
  readonly key: string;
  readonly contentType: string;
  /** The version of the ORIGINAL bytes, which is what an address names. */
  readonly version: string;
  /** What the address claimed, if it claimed anything. */
  readonly requestedVersion: string | null;
  /** Set when the result also depends on something outside the address. */
  readonly revalidate?: boolean;
  /** Tells a variant's validator apart from the original's. */
  readonly variant?: string;
  /** Asked for as a file to keep, whatever a browser could show. */
  readonly download?: boolean;
}

export function servingHeaders(input: ServingInput): Record<string, string> {
  const pdf = input.contentType === 'application/pdf';
  // The key is this module's own `uuid-name.ext`, already URL-safe.
  const name = (input.key.split('/').pop() ?? 'file').replace(/^[0-9a-f-]{36}-/, '').replace(/[^\w.-]/g, '');
  return {
    'Content-Type': input.contentType,
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `${INLINE.test(input.contentType) && !input.download ? 'inline' : 'attachment'}; filename="${name || 'file'}"`,
    // `sandbox` breaks browsers' own PDF viewer, which already isolates a PDF.
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:${pdf ? '' : '; sandbox'}`,
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Cache-Control':
      input.requestedVersion === input.version && !input.revalidate ? IMMUTABLE : REVALIDATE,
    ETag: `"${input.version}${input.variant ? `-${input.variant}` : ''}"`,
    'Accept-Ranges': 'bytes',
  };
}

/** One `bytes=` range over a body, `null` for none, `invalid` for unsatisfiable. */
export function rangeOf(
  header: string | undefined,
  size: number,
): { readonly start: number; readonly end: number } | null | 'invalid' {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  // Several ranges at once, or another unit: answering in full is allowed.
  if (!match || (match[1] === '' && match[2] === '')) return null;
  const start = match[1] === '' ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = match[1] === '' || match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  return start > end || start >= size ? 'invalid' : { start, end };
}
