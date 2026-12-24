/**
 * Contracts · content-to-show.ts
 * Whether a page or a post has anything in it for a reader, and the one rule
 * that follows: nothing empty is made visible.
 *
 * Asked by the editors before a save and by the API on every way in: create,
 * save, schedule, bulk, restore. A photo with no words is an ordinary post, so
 * "empty" means nothing a reader would SEE, not nothing to read.
 * Layer: contracts (pure functions).
 */

/**
 * Reads a tag from after its `<`, taking quoted values whole: an alt text may
 * hold a `>`. Answers where it ends, or -1 when nothing closes it, or when
 * `found` says there is no need to go on.
 *
 * `passed` is what makes this quick. From one place outside quotes the rest
 * always reads the same, so a place that led nowhere once is not read again;
 * as a pattern, a megabyte of `<a ` was, and froze the editor it was typed in.
 */
function readTag(html: string, from: number, passed: Uint8Array, found?: (at: number) => boolean): number {
  for (let at = from; at < html.length && passed[at] === 0; at += 1) {
    passed[at] = 1;
    const char = html[at]!;
    if (char === '>') return at;
    if (found?.(at)) return -1;
    if (char === '"' || char === "'") {
      at = html.indexOf(char, at + 1);
      if (at === -1) return -1;
    }
  }
  return -1;
}

const SPACE = /\s/;
/** Somewhere to load a picture or a player from. Without one it draws nothing. */
const SOURCE = /\ssrc\s*=\s*["']?[^\s"'>]/iy;
const ADDRESS = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/iy;
const DRAWN = /<(?:td|th|hr)\b/i;

function matchAt(pattern: RegExp, html: string, at: number): RegExpExecArray | null {
  if (!SPACE.test(html[at]!)) return null;
  pattern.lastIndex = at;
  return pattern.exec(html);
}

function hasMedia(html: string): boolean {
  const passed = new Uint8Array(html.length);
  for (const start of html.matchAll(/<(?:img|iframe|video|audio)\b/gi)) {
    let loads = false;
    readTag(html, start.index + start[0].length, passed, (at) => (loads = matchAt(SOURCE, html, at) !== null));
    if (loads) return true;
  }
  return false;
}

function linksToFile(html: string): boolean {
  const passed = new Uint8Array(html.length);
  let end = 0;
  for (const start of html.matchAll(/<a\b/gi)) {
    if (start.index < end) continue;
    let link: RegExpExecArray | null = null;
    readTag(html, start.index + 2, passed, (at) => (link = matchAt(ADDRESS, html, at)) !== null);
    if (link === null) continue;
    const [whole, double, single] = link as RegExpExecArray;
    if (isFile(double ?? single ?? '')) return true;
    end = (link as RegExpExecArray).index + whole.length;
  }
  return false;
}

function wordsOf(html: string): string {
  const passed = new Uint8Array(html.length);
  let words = '';
  let from = 0;
  for (let at = html.indexOf('<'); at !== -1; at = html.indexOf('<', at)) {
    const end = readTag(html, at + 1, passed);
    if (end === -1) {
      at += 1;
      continue;
    }
    words += html.slice(from, at);
    at = from = end + 1;
  }
  return words + html.slice(from);
}

const UNSEEN = /&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|ZeroWidthSpace|#160|#xa0|#8203|#x200b);|[\u200b-\u200d\u2060\ufeff]/gi;

/** The library's own address, or any address that ends in a file's name. */
const isFile = (href: string): boolean => {
  const path = href.replace(/^(?:[a-z]+:)?\/\/[^/?#]*/i, '').split(/[?#]/, 1)[0]!;
  return /^\/files\/./.test(path) || (/\/[^/]+\.[a-z0-9]{2,5}$/i.test(path) && !/\.(?:html?|php|aspx?)$/i.test(path));
};

/** Nothing in it a reader would see: no words, picture, video, table, rule or file. */
export const isRichTextBlank = (html: string): boolean =>
  !hasMedia(html) &&
  !DRAWN.test(html) &&
  !linksToFile(html) &&
  wordsOf(html).replace(UNSEEN, ' ').trim() === '';

export interface ContentToShow {
  readonly body: string;
  /** A featured image is something to see by itself. */
  readonly hasImage: boolean;
  /** A page drawn by a template of its own shows what that template holds, whatever its text. */
  readonly hasTemplate?: boolean;
  /** `scheduled` is a promise to show it, so it is held to the same rule. */
  readonly visibility: 'visible' | 'scheduled' | 'hidden';
}

const isEmpty = (content: ContentToShow): boolean =>
  !content.hasImage && !content.hasTemplate && isRichTextBlank(content.body);

/**
 * Whether this change would put an empty page or post in front of readers.
 *
 * One that readers already see empty, from before there was a rule, may be
 * edited and stay where it is. It is refused only once it has been hidden.
 */
export function wouldShowNothing(next: ContentToShow, before: ContentToShow | null): boolean {
  if (next.visibility === 'hidden' || !isEmpty(next)) return false;
  const alreadySo = before?.visibility === 'visible' && isEmpty(before);
  return !(alreadySo && next.visibility === 'visible');
}
