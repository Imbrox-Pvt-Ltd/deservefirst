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

/** Inside a tag. Quoted values are taken whole: an alt text may hold a `>`. */
const INSIDE = `(?:[^>"']|"[^"]*"|'[^']*')`;
const TAG = new RegExp(`<${INSIDE}*>`, 'g');
/** A picture or a player with somewhere to load from. Without one it draws nothing. */
const MEDIA = new RegExp(`<(?:img|iframe|video|audio)\\b${INSIDE}*?\\ssrc\\s*=\\s*["']?[^\\s"'>]`, 'i');
const DRAWN = /<(?:td|th|hr)\b/i;
const LINK = new RegExp(`<a\\b${INSIDE}*?\\shref\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gi');
const UNSEEN = /&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|ZeroWidthSpace|#160|#xa0|#8203|#x200b);|[\u200b-\u200d\u2060\ufeff]/gi;

/** The library's own address, or any address that ends in a file's name. */
const isFile = (href: string): boolean => {
  const path = href.replace(/^(?:[a-z]+:)?\/\/[^/?#]*/i, '').replace(/[?#].*$/, '');
  return /^\/files\/./.test(path) || (/\/[^/]+\.[a-z0-9]{2,5}$/i.test(path) && !/\.(?:html?|php|aspx?)$/i.test(path));
};

/** Nothing in it a reader would see: no words, picture, video, table, rule or file. */
export const isRichTextBlank = (html: string): boolean =>
  !MEDIA.test(html) &&
  !DRAWN.test(html) &&
  ![...html.matchAll(LINK)].some(([, double, single]) => isFile(double ?? single ?? '')) &&
  html.replace(TAG, '').replace(UNSEEN, ' ').trim() === '';

export interface ContentToShow {
  readonly body: string;
  /** A featured image is something to see by itself. */
  readonly hasImage: boolean;
  /** `scheduled` is a promise to show it, so it is held to the same rule. */
  readonly visibility: 'visible' | 'scheduled' | 'hidden';
}

const isEmpty = (content: ContentToShow): boolean =>
  !content.hasImage && isRichTextBlank(content.body);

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
