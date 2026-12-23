/**
 * Contracts · text-limits.ts
 * How long a text may be, by the name of the field that carries it.
 *
 * One table for the editors, the admin's server and the API. The API applies it
 * as a request enters, before anything reads the text: a check that is quick on
 * a name can take seconds on sixty thousand letters, and everybody waits. A
 * field that is not named here gets the ordinary limit, so a new one is
 * limited before anybody has thought about it.
 * Layer: contracts (pure).
 */

const MB = 1024 * 1024;

/** The text of a page, a post or a policy, as HTML in UTF-8. Three bytes a character in Japanese. */
export const RICH_TEXT_MAX_BYTES = MB;
/**
 * What carries one. Quotes and line breaks take two bytes inside JSON, so a
 * text at its limit can need twice as many, and an excerpt travels with it.
 */
export const RICH_TEXT_REQUEST_BYTES = 2.5 * MB;

/** The most in one field of an ordinary form, which must fit an action after encoding. */
export const ACTION_TEXT_MAX_BYTES = 400 * 1024;

/** Characters in any field that is not named below. */
export const ORDINARY_TEXT_MAX = 10_000;
/** Characters in one field of a storefront form. Its own forms ask for less, in the page. */
export const FORM_TEXT_MAX = 20_000;
/** Characters in an address without its host, and in one value of its query. */
export const ADDRESS_MAX = 4_000;
/** Characters in an email address. No mail server takes a longer one. */
export const EMAIL_MAX = 254;
/** How deep a JSON body may nest. */
export const BODY_DEPTH_MAX = 64;

/** Bytes, for the few that hold a document. It covers everything inside the field too. */
const DOCUMENTS: Readonly<Record<string, number>> = {
  body: RICH_TEXT_MAX_BYTES,
  excerpt: 128 * 1024,
  /** These go through a server action, which takes one megabyte once encoded. */
  description: ACTION_TEXT_MAX_BYTES,
  content: ACTION_TEXT_MAX_BYTES,
  /** The store's own fields on a post, a page or a blog; the API has a lower limit for each. */
  fields: ACTION_TEXT_MAX_BYTES,
  /** A setting of a theme, or a custom field: either may hold a document. */
  value: ACTION_TEXT_MAX_BYTES,
  /** The same settings, sent back all together by an undo. */
  settings: ACTION_TEXT_MAX_BYTES,
  /** A translation of any of these. */
  values: RICH_TEXT_MAX_BYTES,
  csv: MB,
  /** Files inside JSON. Their routes say how large the request may be. */
  archiveBase64: Infinity,
  contentBase64: Infinity,
  wasmBase64: Infinity,
};

export interface TextTooLong {
  /** Where it is in the body, such as `seo.title`. */
  readonly field: string;
  readonly max: number;
  readonly unit: 'characters' | 'bytes';
  readonly size: number;
}

const encoder = new TextEncoder();
export const bytesIn = (text: string): number => encoder.encode(text).byteLength;

function overLimit(field: string, text: string, document: number | null): TextTooLong | null {
  if (document === null) {
    const max = /(?:^|\.)email$/.test(field) ? EMAIL_MAX : ORDINARY_TEXT_MAX;
    return text.length > max ? { field, max, unit: 'characters', size: text.length } : null;
  }
  // Never more than three bytes a character, so most need no counting.
  if (text.length * 3 <= document) return null;
  const size = bytesIn(text);
  return size > document ? { field, max: document, unit: 'bytes', size } : null;
}

/** The first text in a parsed body that is too long, or `'too-deep'`. */
export function tooLongIn(body: unknown): TextTooLong | 'too-deep' | null {
  const waiting: { value: unknown; field: string; document: number | null; depth: number }[] = [
    { value: body, field: '', document: null, depth: 0 },
  ];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const { value, field, document, depth } = next;
    if (typeof value === 'string') {
      const found = overLimit(field, value, document);
      if (found) return found;
    } else if (value !== null && typeof value === 'object') {
      if (depth >= BODY_DEPTH_MAX) return 'too-deep';
      const inList = Array.isArray(value);
      for (const key of Object.keys(value)) {
        // A name is text too, and custom ones are searched like any other.
        if (key.length > ORDINARY_TEXT_MAX) {
          return { field, max: ORDINARY_TEXT_MAX, unit: 'characters', size: key.length };
        }
        const inside = (value as Record<string, unknown>)[key];
        // Only what can be too long is looked at again.
        if (typeof inside === 'string' ? inside.length <= EMAIL_MAX : inside === null || typeof inside !== 'object') continue;
        const named = !inList && Object.hasOwn(DOCUMENTS, key) ? DOCUMENTS[key]! : null;
        waiting.push({
          value: inside,
          field: field === '' ? key.slice(0, 100) : `${field}.${key.slice(0, 100)}`,
          document: named ?? document,
          depth: depth + 1,
        });
      }
    }
  }
  return null;
}

/** Whether an address, as requested, is one anything here would have made. */
export function addressFits(path: string, query: URLSearchParams): boolean {
  if (path.length > ADDRESS_MAX) return false;
  for (const [name, value] of query) if (name.length > ADDRESS_MAX || value.length > ADDRESS_MAX) return false;
  return true;
}

/** The sentence for it, by its catalogue key. Whole numbers: `1.3` is not written so in French. */
export function tooLongReason({ max, unit, size }: TextTooLong): {
  readonly reason: string;
  readonly params: Readonly<Record<string, number>>;
} {
  return unit === 'bytes'
    ? { reason: 'error.textTooLong', params: { over: Math.ceil((size / max - 1) * 100), max: max / 1024 } }
    : { reason: 'error.tooLong', params: { max } };
}
