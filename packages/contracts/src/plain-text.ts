/**
 * Contracts · plain-text.ts
 * Text somebody typed with line breaks, as the paragraphs they meant.
 *
 * HTML draws a line break as a space, so a policy typed as plain text was one
 * block to a reader. Only what stands outside every block is changed: a
 * heading, a list or a paragraph that is already marked up stays as it is.
 * Layer: contracts (pure).
 */

const BLOCKS =
  'address|article|aside|blockquote|dd|details|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|iframe|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul|video';
const VOID = new Set(['hr']);

function paragraphs(text: string): string {
  if (!/[^\s]/.test(text)) return text;
  return text
    .trim()
    .split(/\n[^\S\n]*\n\s*/)
    // Somebody who writes `<br>` breaks lines with that, and not with both.
    .map((part) => `<p>${/<br\b/i.test(part) ? part : part.split('\n').map((line) => line.trim()).join('<br>')}</p>`)
    .join('');
}

/** Expects HTML that was cleaned: any `<` in it starts a tag. */
export function withParagraphs(html: string): string {
  const text = html.replace(/\r\n?/g, '\n');
  // Past the last `>` there is no tag, so the pattern is not run there.
  const end = text.lastIndexOf('>') + 1;
  let out = '';
  let from = 0;
  let depth = 0;
  // pattern-from: our own list of element names.
  for (const tag of text.slice(0, end).matchAll(new RegExp(`<(/?)(${BLOCKS})(?=[\\s/>])[^>]*>`, 'gi'))) {
    const closes = tag[1] === '/';
    if (depth === 0) {
      out += paragraphs(text.slice(from, tag.index));
      from = tag.index;
    }
    if (!VOID.has(tag[2]!.toLowerCase())) depth = Math.max(0, depth + (closes ? -1 : 1));
    if (depth === 0) {
      const after = tag.index + tag[0].length;
      out += text.slice(from, after);
      from = after;
    }
  }
  return out + (depth === 0 ? paragraphs(text.slice(from)) : text.slice(from));
}
