/**
 * Storefront · engine/filters/picture-size.ts
 * What `image_tag` knows of the picture behind an address `image_url` made.
 *
 * `{{ image | image_url: width: 400 | image_tag }}` hands over a string, and a
 * string has no alternative text and no size. So the first filter notes both
 * under the address and the second looks them up, for as long as the page is
 * being drawn. An address nobody noted is a picture we know nothing of.
 * Layer: engine.
 */

import type { RenderContext } from '../context';
import { numberArg, stringify } from '../types';

export interface PictureSize {
  readonly alt: string;
  /** As the address asks for it. Null when the library has no size for it. */
  readonly width: number | null;
  readonly height: number | null;
  /** The file's own width: nothing is ever drawn larger. */
  readonly widest: number | null;
}

type Noted = Map<string, PictureSize>;
/** By render: its set of escaped texts is made with it and goes with it. */
const drawn = new WeakMap<object, Noted>();
const keyOf = (context: RenderContext): object => context.escaped ?? context;

export function rememberPicture(
  context: RenderContext,
  url: string,
  value: unknown,
  named: Readonly<Record<string, unknown>>,
): string {
  if (url === '' || value === null || typeof value !== 'object') return url;
  const { alt, width, height } = value as { alt?: unknown; width?: unknown; height?: unknown };
  const own = { width: numberArg(width, 0), height: numberArg(height, 0) };
  const known = own.width > 0 && own.height > 0;
  const key = keyOf(context);
  const noted = drawn.get(key) ?? (new Map() as Noted);
  drawn.set(key, noted);
  noted.set(url, {
    alt: stringify(alt),
    ...(known ? sizeAsked(own, named) : { width: null, height: null }),
    widest: known ? own.width : null,
  });
  return url;
}

export const pictureAt = (context: RenderContext, url: string): PictureSize | undefined => drawn.get(keyOf(context))?.get(url);

/** The size the image service answers with: never larger, and in proportion unless cut or padded. */
function sizeAsked(
  own: { readonly width: number; readonly height: number },
  named: Readonly<Record<string, unknown>>,
): { width: number; height: number } {
  const width = Math.round(numberArg(named.width, 0));
  const height = Math.round(numberArg(named.height, 0));
  if (width > 0 && height > 0 && (named.crop || named.pad_color)) {
    return { width: Math.min(width, own.width), height: Math.min(height, own.height) };
  }
  const share = Math.min(1, width > 0 ? width / own.width : 1, height > 0 ? height / own.height : 1);
  return { width: Math.max(1, Math.round(own.width * share)), height: Math.max(1, Math.round(own.height * share)) };
}
