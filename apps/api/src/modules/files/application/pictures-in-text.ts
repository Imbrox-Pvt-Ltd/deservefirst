/**
 * Files · application/pictures-in-text.ts
 * A picture in the text of a post is sent as large as it is shown.
 *
 * An editor writes the address of the file and nothing more, so every reader
 * got the photograph as it came from the camera. Here, on the finished page,
 * such a picture is given its sizes. Nothing stored changes, so a post written
 * last year gains as well.
 *
 * Only what a text editor writes is touched: this store's own file at its plain
 * address, in a tag without a class or sizes of its own. A theme's pictures, a
 * picture from another site and one already asked for in a size stay as they
 * are. A moving picture and a drawing keep their file and are only given room.
 * Layer: application.
 */

import { isImage, isResizable, type StoredFile } from '../domain';

/** The copies offered. Few, because each is made and kept once per width. */
const WIDTHS = [400, 800, 1200, 1600, 2000];
/** The widest a column of text gets, near enough. A browser that measures does not use it. */
const COLUMN = 1000;

const WRITTEN = new Set(['src', 'alt', 'title', 'width', 'height', 'loading', 'style']);
const PICTURE = /<img((?:\s+[a-z-]+="[^"<>]*")+)\s*\/?>/g;
const ATTRIBUTE = /(?<![a-z-])([a-z-]+)="([^"]*)"/g;
const OWN_FILE = /\/files\/([A-Za-z0-9_-]+)\/files\/([0-9a-f-]{36})-[A-Za-z0-9._-]*(\?v=[0-9a-f]+)?$/;

type Pictured = Pick<StoredFile, 'mimeType' | 'width' | 'height'>;

const edge = (value: string | undefined): number | null =>
  value !== undefined && /^\d{1,5}$/.test(value) && Number(value) > 0 ? Number(value) : null;

/** `resizes`: whether this install can make copies. Without them only the room is given. */
export function withPictureSizes(
  html: string,
  storeId: string,
  files: ReadonlyMap<string, Pictured>,
  resizes: boolean,
): string {
  let first = true;
  return html.replace(PICTURE, (tag, source: string) => {
    const given = new Map<string, string>();
    for (const [, name, value] of source.matchAll(ATTRIBUTE)) {
      if (!WRITTEN.has(name!) || given.has(name!)) return tag;
      given.set(name!, value!);
    }
    const address = OWN_FILE.exec(given.get('src') ?? '');
    const file = address && address[1] === storeId ? files.get(address[2]!) : undefined;
    if (!address || !file || !isImage(file.mimeType)) return tag;

    const added = new Map<string, string>();
    // The first one may be what the reader came for, so it does not wait.
    if (!first && !given.has('loading')) added.set('loading', 'lazy');
    first = false;

    const { width, height } = file;
    if (width && height) {
      const [asked, askedHeight] = [edge(given.get('width')), edge(given.get('height'))];
      if (!given.has('height') && (asked || !given.has('width'))) {
        const shown = asked ?? width;
        if (!asked) added.set('width', String(shown));
        added.set('height', String(Math.max(1, Math.round((shown * height) / width))));
        // Or a theme that only narrows a wide picture would squash it.
        given.set('style', [given.get('style')?.replace(/;\s*$/, ''), 'height: auto'].filter(Boolean).join('; '));
      }
      if (resizes && isResizable(file.mimeType)) {
        const shown = asked ?? (askedHeight ? Math.round((askedHeight * width) / height) : width);
        const widths = [...WIDTHS.filter((one) => one < width), Math.min(width, WIDTHS.at(-1)!)];
        const src = given.get('src')!;
        const join = address[3] ? '&amp;' : '?';
        added.set('srcset', [...new Set(widths)].map((one) => `${src}${join}width=${one} ${one}w`).join(', '));
        const column = Math.min(shown, COLUMN);
        const sizes = `(max-width: ${column}px) 100vw, ${column}px`;
        // A browser that knows "auto" measures the picture's own place instead.
        added.set('sizes', (added.get('loading') ?? given.get('loading')) === 'lazy' ? `auto, ${sizes}` : sizes);
      }
    }
    return `<img ${[...given, ...added].map(([name, value]) => `${name}="${value}"`).join(' ')}>`;
  });
}
