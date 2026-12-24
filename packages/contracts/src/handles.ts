/**
 * Contracts · handles.ts
 * The address a title becomes, for posts, pages, blogs, entries and content types.
 *
 * Latin text is spelled in plain letters, as it always was: "Crème brûlée" is
 * `creme-brulee`. Letters of every other script are kept as they are, with
 * their vowel signs, because `новости` is a word its readers search for and
 * `post-7` is not. Nothing is swapped for a letter that looks like it: inside
 * one store only its own staff make addresses.
 *
 * Shared by the API, which stores it, and the admin, which shows it while a
 * title is typed. An address that exists is never spelled again.
 * Layer: contracts (pure).
 */

/** What the column holds. Counted in bytes as well: encoded in a link, one letter may be nine characters. */
export const HANDLE_LENGTH = 255;

/** The longest path a redirect can be kept for. */
export const REDIRECT_PATH_LENGTH = 255;

/** Latin letters that are one code point and not a letter plus a mark. */
const NOT_COMPOSED: Readonly<Record<string, string>> = {
  ø: 'o', Ø: 'o',
  đ: 'd', Đ: 'd', ð: 'd', Ð: 'd',
  ł: 'l', Ł: 'l',
  æ: 'ae', Æ: 'ae',
  œ: 'oe', Œ: 'oe',
  ß: 'ss', ẞ: 'ss',
  þ: 'th', Þ: 'th',
  ı: 'i', İ: 'i',
};

/**
 * A letter or digit of a script other than Latin. Signs that Latin text uses
 * and Unicode files elsewhere (`µ`, `Ω` for ohm, the Hawaiian `ʻ`) are not.
 */
const OTHER = '(?![\\p{Script=Latin}\\p{Default_Ignorable_Code_Point}0-9\\u02b0-\\u02ff])[\\p{L}\\p{Nd}\\u3007]';
// pattern-from: OTHER, written above. So are the next two.
const HAS_OTHER = new RegExp(OTHER, 'u');
const INVISIBLE = /\p{Default_Ignorable_Code_Point}+/gu;
/** Without the characters nobody sees: zero width, direction marks, tag letters. */
export const withoutInvisible = (text: string): string => text.replace(INVISIBLE, '');
/** Accents, except on a letter that is kept, where й is not и. */
// pattern-from: OTHER.
const LATIN_MARKS = new RegExp(`((?:${OTHER})\\p{M}+)|[\\u0300-\\u036f]+`, 'gu');
// pattern-from: OTHER.
const BETWEEN = new RegExp(`((?:${OTHER})\\p{M}*)|(?:(?!${OTHER})[^a-z0-9])+`, 'gu');

/** Simpler forms of the same letters. Two Thai and Lao vowels would come apart, so they are left whole. */
const simplified = (text: string): string => text.replace(/[^\u0e33\u0eb3]+/g, (part) => part.normalize('NFKD'));

/** As much of an address as fits, never half a letter or a letter without its vowel sign. */
function fitted(handle: string, limit: number): string {
  if (handle.length * 3 <= limit) return handle;
  let kept = '';
  let bytes = 0;
  for (const [letter] of handle.matchAll(/\P{M}\p{M}*/gu)) {
    bytes += new TextEncoder().encode(letter).length;
    if (bytes > limit) break;
    kept += letter;
  }
  return kept;
}

/** The address for a text, or nothing when it holds no letter or digit. */
export function handleFrom(text: string, limit: number = HANDLE_LENGTH): string {
  const latin = text.replace(/[øØđĐðÐłŁæÆœŒßẞþÞıİ]/g, (letter) => NOT_COMPOSED[letter]!).replace(/[\u00b5\u2126]/g, ' ');
  const simple = simplified(latin);
  // Joiners and direction marks inside a word of another script part nothing.
  const visible = HAS_OTHER.test(simple) ? withoutInvisible(simple) : simple;
  const handle = visible
    .replace(LATIN_MARKS, (_, kept?: string) => kept ?? '')
    .toLowerCase()
    .replace(BETWEEN, (_, kept?: string) => kept ?? '-')
    .normalize('NFC')
    .replace(/^-+|-+$/g, '');
  return fitted(handle, limit);
}

/** `news`, or `news-2` when that is taken, with the number inside the limit. */
export function freeHandle(base: string, taken: ReadonlySet<string>, limit: number = HANDLE_LENGTH): string {
  if (!taken.has(base)) return base;
  for (let number = 2; number < 1_000; number += 1) {
    const ending = `-${number}`;
    const candidate = `${fitted(base, limit - ending.length)}${ending}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(`Could not find a free address for "${base}" after 999 attempts`);
}

/** Whether a word mixes Latin with Cyrillic or Greek letters, which may look the same and be another word. */
export const mixesScripts = (handle: string): boolean =>
  handle.split('-').some((word) => /[a-z]/.test(word) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word));
