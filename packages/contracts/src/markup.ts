/**
 * Contracts · markup.ts
 * Taking tags out of text, in time that grows with the text and no faster.
 *
 * `/<[^>]*>/` reads to the end of the text for every `<` nothing closes, so a
 * megabyte of them took minutes and nobody else was answered meanwhile. Past
 * the last `>` there is no tag to find, so that part is not searched.
 * Layer: contracts (pure).
 */

/** Replaces what `pattern` finds. It must be global, and end at a tag's `>`. */
export function replaceTags(html: string, pattern: RegExp, by: string): string {
  const end = html.lastIndexOf('>') + 1;
  return html.slice(0, end).replace(pattern, by) + html.slice(end);
}

/** The text without its tags, each one leaving `by` where it was. */
// slow-pattern: `replaceTags` gives it no text after the last `>`.
export const stripTags = (html: string, by = ''): string => replaceTags(html, /<[^>]*>/g, by);
