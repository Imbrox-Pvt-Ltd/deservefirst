/**
 * Storefront · domain/plain-text.ts
 * What rich text says, without its markup.
 *
 * One rule for an excerpt, wherever it is shown. What an author writes is HTML
 * from the staff editor and stays HTML where markup is wanted: `article.excerpt`
 * and a feed's summary, both marked as HTML. Everywhere else, `article.summary`,
 * a meta description and structured data, it is the words themselves: `&`, not
 * `&amp;`. Text, so whoever prints it escapes it once, as with a title.
 *
 * There were three copies of this and two left the entities in, which is how a
 * reader came to see `&amp;`.
 * Layer: domain (pure).
 */

import { replaceTags, stripTags } from '@deservefirst/contracts';

/** Elements that end a line. Without a space there, two sentences run together. */
// slow-pattern: `replaceTags` gives it no text after the last `>`.
const BOUNDARY =
  /<\/?(?:address|article|aside|blockquote|br|caption|dd|details|div|dl|dt|figcaption|figure|h[1-6]|hr|li|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi;

const NAMED: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£',
};

/** Once and in one pass: `&amp;lt;` is somebody writing about `&lt;`. */
function decoded(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex, decimal, name) => {
    if (name) return NAMED[String(name).toLowerCase()] ?? whole;
    const code = hex ? parseInt(String(hex), 16) : Number(decimal);
    const printable = code >= 0x20 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
    return printable ? String.fromCodePoint(code) : ' ';
  });
}

export function plainText(html: string): string {
  return decoded(stripTags(replaceTags(html, BOUNDARY, ' '))).replace(/\s+/g, ' ').trim();
}

/**
 * The opening of a text, cut where a reader would stop.
 *
 * On a word where there is one, which in Japanese or Thai is not a matter of
 * spaces, and never inside a character: an emoji or a letter with its accent
 * can be several units long and half of one prints as a box.
 */
export function openingOf(text: string, max: number): string {
  if (text.length <= max) return text;
  const near = text.slice(0, max * 2);
  const fit = (granularity: 'word' | 'grapheme'): string => {
    let kept = 0;
    for (const { segment } of new Intl.Segmenter(undefined, { granularity }).segment(near)) {
      if (kept + segment.length > max) break;
      kept += segment.length;
    }
    return near.slice(0, kept);
  };
  const words = fit('word');
  // One very long word would leave next to nothing.
  const cut = words.length > max / 2 ? words : fit('grapheme');
  // The mark says the text goes on, so what ended a sentence there goes.
  // slow-pattern: cut to `max` above, and nobody asks for more than 320.
  return `${cut.replace(/[\s.,;:…。、]+$/u, '')}…`;
}

/** Scripts written without spaces, where a word's beginning is not marked. */
const UNSPACED =
  /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

const folded = (text: string): string =>
  text.normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase();

/**
 * Whether rich text says this, at the beginning of a word.
 *
 * "mill" finds "Mills" and not "family of windmills": long text holds most
 * short runs of letters somewhere, so matching inside words finds everything.
 * Its markup is not read, or "strong" would find every post with bold in it.
 */
export function mentions(html: string, terms: string): boolean {
  const wanted = folded(terms.replace(/\s+/g, ' ').trim());
  if (wanted === '') return false;
  const text = folded(plainText(html));
  const anywhere = UNSPACED.test(wanted);
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    // By character: the one before may be two units long.
    const before = [...text.slice(Math.max(0, at - 2), at)].pop() ?? '';
    if (anywhere || !/[\p{L}\p{N}]/u.test(before)) return true;
  }
  return false;
}
