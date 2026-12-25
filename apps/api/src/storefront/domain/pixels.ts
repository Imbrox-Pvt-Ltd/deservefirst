/**
 * Storefront · domain/pixels.ts
 * A merchant's own script that hears what visitors do.
 *
 * It never runs in the page. Each pixel is a document of its own in a frame
 * with `sandbox="allow-scripts"` and nothing else, and the document says the
 * same about itself in its policy. The browser then gives it an origin that is
 * nobody's: no cookies, no storage, no way to read or change the page, no
 * forms, no windows. It hears events the page chooses to tell it.
 *
 * The document is the same for everybody, so its inline scripts are named by
 * their hash instead of a nonce, and it can be kept like any other file.
 * Layer: domain (pure).
 */

import { createHash } from 'node:crypto';

import { PRIVACY_PURPOSES, type PrivacyPurpose } from './visitor-privacy';

export const PIXEL_NAME_MAX = 50;
export const PIXEL_CODE_MAX = 50_000;
/** Each one is a document in the visitor's browser. */
export const PIXELS_MAX = 20;

export interface Pixel {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly connected: boolean;
  /** What a visitor must have allowed before it is loaded. Empty: nothing. */
  readonly purposes: readonly PrivacyPurpose[];
  /** Data it collects counts as sold or shared, so an opt-out stops it. */
  readonly sellsData: boolean;
  readonly version: number;
  /** The partners who added or changed it: their code stays when their access ends. */
  readonly partnerIds?: readonly string[];
}

/** What the page has to know of one; never its code. */
export type PixelCard = Pick<Pixel, 'id' | 'purposes' | 'sellsData' | 'version'>;

export type PixelRefusal =
  | 'pixel.error.nameMissing'
  | 'pixel.error.nameLong'
  | 'pixel.error.nameTaken'
  | 'pixel.error.codeMissing'
  | 'pixel.error.codeLong'
  | 'pixel.error.codeTags'
  | 'pixel.error.codeBroken'
  | 'pixel.error.purposes'
  | 'pixel.error.tooMany'
  | 'pixel.error.gone'
  | 'pixel.error.changed';

/** As a browser reads it from a document, or the hash would not be of the same text. */
export const pixelCode = (value: unknown): string =>
  (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').replaceAll('\u0000', '');

/** Code is JavaScript alone. Any of these would end the script it stands in, or hide its end. */
export const hasMarkup = (code: string): boolean => /<\/?script|<!--/i.test(code);

export function purposesOf(value: unknown): readonly PrivacyPurpose[] | null {
  if (!Array.isArray(value)) return null;
  const known = PRIVACY_PURPOSES.filter((purpose) => value.includes(purpose));
  return known.length === new Set(value).size ? known : null;
}

const PIXEL_PATH = '/platform/pixels/';

/** The version is in the address, so a browser may keep what it has. */
export const pixelPath = (pixel: Pick<Pixel, 'id' | 'version'>): string =>
  `${PIXEL_PATH}${encodeURIComponent(pixel.id)}?v=${pixel.version}`;

export function pixelIdIn(path: string): string | null {
  const id = path.startsWith(PIXEL_PATH) ? path.slice(PIXEL_PATH.length) : '';
  return /^[\w-]{1,64}$/.test(id) ? id : null;
}

/* Runs in the frame, never here: `toString()` below ships its text. */
/* eslint-disable @typescript-eslint/no-explicit-any */
declare const window: any;

function frameSide(): void {
  const subscribers: { name: string; hear: (event: any) => void }[] = [];
  const heard: any[] = [];
  const tell = (one: { name: string; hear: (event: any) => void }, event: any): void => {
    if (one.name !== 'all_events' && one.name !== event.name) return;
    try {
      one.hear(event);
    } catch (error) {
      // One failing listener must not keep the event from the next.
      setTimeout(() => { throw error; });
    }
  };
  const analytics = {
    subscribe(name: string, hear: (event: any) => void): void {
      if (typeof hear !== 'function') throw new TypeError('analytics.subscribe needs a function');
      const one = { name: String(name), hear };
      subscribers.push(one);
      heard.forEach((event) => tell(one, event));
    },
  };
  Object.defineProperty(window, 'analytics', { value: Object.freeze(analytics) });
  const connect = (message: any): void => {
    if (message.source !== window.parent || !message.ports[0]) return;
    window.removeEventListener('message', connect);
    message.ports[0].onmessage = ({ data }: any) => {
      heard.push(data);
      subscribers.forEach((one) => tell(one, data));
    };
  };
  window.addEventListener('message', connect);
}

const FRAME_SCRIPT = `(${frameSide.toString()})();`;

const hashOf = (script: string): string => `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

export function pixelDocument(pixel: Pick<Pixel, 'code'>): {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
} {
  // The line break keeps a last line that is a comment from hiding the end.
  const code = `\n${pixel.code}\n`;
  return {
    body: `<!doctype html><meta charset="utf-8"><title></title><script>${FRAME_SCRIPT}</script><script>${code}</script>`,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': [
        // Said here as well as on the frame: opened by itself, it is nobody's page either.
        'sandbox allow-scripts',
        "default-src 'none'",
        `script-src ${hashOf(FRAME_SCRIPT)} ${hashOf(code)} 'strict-dynamic' https:`,
        'connect-src https:',
        'img-src https: data:',
        "base-uri 'none'",
        "form-action 'none'",
        "frame-ancestors 'self'",
      ].join('; '),
      'x-robots-tag': 'noindex, nofollow',
    },
  };
}
