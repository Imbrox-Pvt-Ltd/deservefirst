/**
 * Storefront · domain/page-parts.ts
 * The tags of a finished page that say something about it.
 *
 * Read once from left to right. One pattern for a whole tag begins again at
 * every `<`, and a page full of tags that never end then takes minutes.
 * Layer: domain (pure).
 */

export interface PagePart {
  /** `script` is structured data; any other script is passed over. */
  readonly kind: 'meta' | 'link' | 'script';
  readonly from: number;
  readonly to: number;
  /** The tag itself, from `<` to `>`. */
  readonly tag: string;
  /** What stands between a script's tags. */
  readonly inside: string;
}

export function* partsOf(html: string): Generator<PagePart> {
  const start = /<(meta|link|script)\b/gi;
  const close = /<\/script>/gi;
  let closes = true;
  for (let found = start.exec(html); found; found = start.exec(html)) {
    const from = found.index;
    const end = html.indexOf('>', from) + 1;
    // Nor does any tag after it end.
    if (end === 0) return;
    start.lastIndex = end;
    const kind = found[1]!.toLowerCase() as PagePart['kind'];
    const tag = html.slice(from, end);
    if (kind !== 'script') {
      yield { kind, from, to: end, tag, inside: '' };
    } else if (closes && /application\/ld\+json/i.test(tag)) {
      close.lastIndex = end;
      const closed = close.exec(html);
      closes = closed !== null;
      if (!closed) continue;
      start.lastIndex = close.lastIndex;
      yield { kind, from, to: close.lastIndex, tag, inside: html.slice(end, closed.index) };
    }
  }
}

/** The page without its comments: a tag in one is no tag. */
export function withoutComments(html: string): string {
  let out = '';
  let at = 0;
  for (;;) {
    const from = html.indexOf('<!--', at);
    const end = from === -1 ? -1 : html.indexOf('-->', from + 4);
    if (end === -1) return out + html.slice(at);
    out += html.slice(at, from);
    at = end + 3;
  }
}
