/**
 * Storefront · domain/tag-address.ts
 * The last part of `/blogs/{blog}/tagged/{tag}`: written here, read back here.
 *
 * A tag is whatever its author typed, `日本語` or `C++` included, and has to
 * survive the round trip without meeting another tag on the way.
 *
 *   **The short form is for tags that lose nothing by it.** "Linen care" is
 *   `linen-care`. "C++" is not `c`: that is a different tag's address.
 *   **One tag owns each short form.** Where "Linen care" and "linen-care" are
 *   both in use, the one already spelled that way keeps it.
 *   **Everything else is written out**, percent-encoded, exactly.
 *
 * Reading goes the other way in the same order, then falls back to what older
 * links did, so an address that worked before still opens something.
 * Layer: domain (pure).
 */

import { handleize } from './handles';

const spelledOut = (tag: string): string =>
  tag.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().trim();

/** Whether the short form drops nothing but case, accents and the kind of gap. */
const losesNothing = (tag: string): boolean =>
  spelledOut(tag).replace(/[\s-]+/g, '-') === handleize(tag);

function ownerOf(short: string, inUse: readonly string[]): string | undefined {
  if (short === '') return undefined;
  const sharing = inUse.filter((tag) => handleize(tag) === short && losesNothing(tag));
  return (
    sharing.find((tag) => tag === short) ??
    sharing.find((tag) => tag.toLowerCase() === short) ??
    [...sharing].sort()[0]
  );
}

export function tagSegment(tag: string, inUse: readonly string[]): string {
  const short = handleize(tag);
  const owns = inUse.includes(tag) ? ownerOf(short, inUse) === tag : losesNothing(tag);
  return encodeURIComponent(owns && short !== '' ? short : tag);
}

/** What `handle` made of a tag while it kept only Latin letters. */
const formerly = (tag: string): string =>
  spelledOut(tag).replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '');

export function tagNamed(segment: string, inUse: readonly string[]): string | undefined {
  let word = segment;
  try {
    word = decodeURIComponent(segment);
  } catch {
    // A stray `%` is part of somebody's typing, not an encoding.
  }
  word = word.normalize('NFC');
  const lower = word.toLowerCase();
  const short = handleize(word);
  return (
    inUse.find((tag) => tag.normalize('NFC') === word) ??
    (losesNothing(word) ? ownerOf(short, inUse) : undefined) ??
    inUse.find((tag) => tag.normalize('NFC').toLowerCase() === lower) ??
    (short === '' ? undefined : inUse.find((tag) => handleize(tag) === short || formerly(tag) === short))
  );
}
