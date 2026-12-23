/**
 * Storefront · domain/handle-in-path.ts
 * The handle one part of a requested address names.
 *
 * A browser asks for `/pages/новости` as `%D0%BD%D0%BE…`. Only bytes that
 * spell a letter beyond ASCII are read, once. An encoded slash, dot, percent
 * sign or control character stays encoded, as does anything malformed, and no
 * handle holds a `%`: such an address leads nowhere, as it always has.
 *
 * Two spellings of one letter (が is one code point or two) and its capital
 * lead to one handle. The page is served at the first and sends the others on.
 * Layer: domain (pure).
 */

import { asSent } from './redirects';

/** What no handle holds and no eye sees: controls, spaces, joiners, direction marks. */
const UNSEEN = /[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}]/u;

const read = (part: string): string =>
  part.replace(/(?:%[89a-f][0-9a-f])+/gi, (bytes) => {
    try {
      const letters = decodeURIComponent(bytes);
      return UNSEEN.test(letters) ? bytes : letters;
    } catch {
      return bytes;
    }
  });

// eslint-disable-next-line no-control-regex
const isPlain = (text: string): boolean => /^[\u0000-\u007f]*$/.test(text);

export function handleInPath(part: string): string {
  const handle = read(part);
  return isPlain(handle) ? handle : handle.normalize('NFC').toLowerCase();
}

/** One spelling of the escapes themselves, so `%d0` and `%D0` are kept once. */
export const sameEscapes = (path: string): string => path.replace(/%[89a-f][0-9a-f]/gi, (byte) => byte.toUpperCase());

/** The address a page or blog address should have been asked by, or null when it was. */
export function properPath(path: string): string | null {
  if (!/%[89a-f]/i.test(path) || !/^\/(?:pages|blogs)\//.test(path)) return null;
  // What follows `tagged` is a tag, which has a spelling of its own.
  const [address = '', ...rest] = path.split(/(?=\/tagged\/)/);
  const proper = address.split('/').map(handleInPath).map(asSent).join('/') + rest.join('');
  return proper === sameEscapes(path) ? null : proper;
}
