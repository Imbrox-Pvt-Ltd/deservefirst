/**
 * Files · application/deleted-pictures.ts
 * A picture deleted from Files leaves the pages it was on.
 *
 * Whoever deletes a file is told that the places using it will stop showing it.
 * The text of a post still names the file, so readers got a broken picture. It
 * is left out here, on the finished page, together with a link or a frame that
 * would then hold nothing. What is stored keeps the picture: if the file comes
 * back, so does the picture. Another site's pictures are never touched.
 * Layer: application.
 */

const FRAMES = new Set(['a', 'div', 'figure', 'p', 'picture', 'span']);
const FRAMES_DEEP = 3;
/** Longer than any opening tag that only frames a picture. */
const TAG_MAX = 2000;
const NAMING = /<(?:img|meta)\s[^<>]*>/g;
const SHARING = /\b(?:property|name)="(?:og|twitter):image(?::[a-z_]+)?"/;
/** What a search engine is told the picture of a post is. */
const DESCRIBED = /,"image":"([^"<>]*)"/g;
const FILE = /\/files\/([A-Za-z0-9_-]+)\/files\/([0-9a-f-]{36})-/;

/** The opening tag that ends at `end`, if it only frames what follows it. */
function frameBefore(html: string, end: number): { readonly from: number; readonly name: string } | null {
  if (html[end - 1] !== '>') return null;
  const near = Math.max(0, end - TAG_MAX);
  const at = html.slice(near, end).lastIndexOf('<');
  if (at < 0) return null;
  const tag = html.slice(near + at, end);
  const name = /^<([a-z]+)[\s>]/.exec(tag)?.[1];
  // A script or the theme editor may look for it.
  return name && FRAMES.has(name) && !/\s(?:id|data-[a-z-]+)[=\s>]/.test(tag) ? { from: near + at, name } : null;
}

const spaceBefore = (html: string, at: number): number => {
  while (at > 0 && ' \n\r\t'.includes(html[at - 1]!)) at -= 1;
  return at;
};
const spaceAfter = (html: string, at: number): number => {
  while (at < html.length && ' \n\r\t'.includes(html[at]!)) at += 1;
  return at;
};

export function withoutDeletedPictures(html: string, storeId: string, deleted: ReadonlySet<string>): string {
  if (deleted.size === 0) return html;
  const isGone = (address = ''): boolean => {
    const named = FILE.exec(address);
    return named !== null && named[1] === storeId && deleted.has(named[2]!);
  };
  let out = '';
  let done = 0;
  for (const match of html.matchAll(NAMING)) {
    const [tag] = match;
    const picture = tag.startsWith('<img');
    if (!isGone((picture ? /\ssrc="([^"]*)"/ : /\scontent="([^"]*)"/).exec(tag)?.[1])) continue;
    if (!picture && !SHARING.test(tag)) continue;

    let from = match.index;
    let to = from + tag.length;
    for (let deep = 0; picture && deep < FRAMES_DEEP; deep += 1) {
      const frame = frameBefore(html, spaceBefore(html, from));
      const end = spaceAfter(html, to);
      if (!frame || frame.from < done || !html.startsWith(`</${frame.name}>`, end)) break;
      from = frame.from;
      to = end + frame.name.length + 3;
    }
    out += html.slice(done, from);
    done = to;
  }
  return (out + html.slice(done)).replace(DESCRIBED, (told, address: string) => (isGone(address) ? '' : told));
}
