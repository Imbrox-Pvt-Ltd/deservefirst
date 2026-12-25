/**
 * Apps · domain/icon.ts
 * The small drawing that stands beside an app's name.
 *
 * It is drawn in the browsers of merchants who never met its author, so what
 * is kept is the cleaned document, and only when it is one plain drawing in one
 * colour. Whoever shows it shows it as a picture, where script does not run.
 * Layer: domain (pure).
 */

import { APP_ICON_MAX_BYTES } from '@deservefirst/contracts';

/** How the icon is told no. The catalogue key is what a person reads. */
export class AppIconError extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  readonly pointer = 'icon';
  readonly params: Readonly<Record<string, number>>;
  constructor(readonly reason: string, params: Readonly<Record<string, number>> = {}) {
    super('The icon is not accepted.');
    this.name = 'AppIconError';
    this.params = params;
  }
}

const SIDE = 16;
/** Shapes, and what groups them. No text, no picture inside the picture, no stylesheet. */
const DRAWS = new Set(['svg', 'g', 'title', 'desc', 'defs', 'clipPath', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);

/** `clean` rebuilds a drawing from its allowlist, or answers null. */
export function iconOf(
  source: string,
  clean: (source: string) => { readonly body: Buffer; readonly width: number | null; readonly height: number | null } | null,
): string {
  if (Buffer.byteLength(source, 'utf8') > APP_ICON_MAX_BYTES) {
    throw new AppIconError('partner.appNav.error.size', { max: APP_ICON_MAX_BYTES / 1024 });
  }
  const cleaned = clean(source);
  if (!cleaned) throw new AppIconError('partner.appNav.error.notSvg');
  if (cleaned.width !== SIDE || cleaned.height !== SIDE) throw new AppIconError('partner.appNav.error.shape', { side: SIDE });

  // Read from the cleaned document, where every attribute is written `name="value"`.
  const icon = cleaned.body.toString('utf8');
  const elements = [...icon.matchAll(/<([\w:.-]+)/g)].map((match) => match[1]!);
  const colours = new Set(
    [...icon.matchAll(/ (?:fill|stroke|stop-color|color)="([^"]*)"/g)]
      .map((match) => match[1]!.trim().toLowerCase())
      .filter((colour) => colour !== '' && colour !== 'none' && colour !== 'transparent'),
  );
  // `style` can say the same in more ways than are worth reading.
  if (elements.some((name) => !DRAWS.has(name)) || colours.size > 1 || / style="/.test(icon)) {
    throw new AppIconError('partner.appNav.error.plain');
  }
  return icon;
}
