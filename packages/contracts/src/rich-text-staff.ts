/**
 * Contracts · rich-text-staff.ts
 * What a store's own staff may put in a body that nobody else may: a text
 * colour, an alignment, where a picture sits, a video from a known host, and a
 * video from the store's own files.
 *
 * Used only by the `staffContent` profile of `sanitiseRichText`. The default
 * profile never reaches this file, so a comment, a policy or a form body is
 * held to the same rules as before it existed.
 *
 * NOTHING HERE PASSES A STRING THROUGH. Each function parses the input against
 * a closed grammar and builds a new value from the parts it recognised. A
 * filter that removed what looked bad from the original would have to know
 * every CSS escape and every way of spelling a host; a rebuild only has to know
 * what a good one looks like.
 * Layer: contracts (pure).
 */

import { ORDINARY_TEXT_MAX } from './text-limits';

const HEX_COLOUR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB_COLOUR = /^rgb\( ?(\d{1,3}) ?, ?(\d{1,3}) ?, ?(\d{1,3}) ?\)$/i;
const ALIGNMENTS = new Set(['left', 'center', 'right', 'justify']);

/** `#rrggbb`, from a hex or `rgb()` colour. Null for every other spelling. */
export function parseRichTextColour(value: string): string | null {
  const trimmed = value.trim();

  if (HEX_COLOUR.test(trimmed)) {
    const digits = trimmed.slice(1).toLowerCase();
    return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits}`;
  }

  const rgb = RGB_COLOUR.exec(trimmed);
  if (!rgb) return null;
  const channels = rgb.slice(1, 4).map(Number);
  if (channels.some((channel) => channel > 255)) return null;
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

export interface StaffStyle {
  /** The rebuilt attribute value, or empty when nothing in it was allowed. */
  readonly css: string;
  /** Whether any declaration was dropped, so the screen can say so. */
  readonly dropped: boolean;
}

/**
 * Rebuilds a `style` attribute from `color`, `background-color`, `text-align`.
 *
 * Properties come out in a fixed order, so sanitising twice cannot reorder
 * them. An escape, a comment, `url()` and `var()` all fail the value grammar;
 * none of them is looked for by name.
 */
export function rebuildStaffStyle(source: string): StaffStyle {
  const kept = new Map<string, string>();
  let dropped = false;

  for (const declaration of source.split(';')) {
    if (declaration.trim() === '') continue;
    const colon = declaration.indexOf(':');
    const property = declaration.slice(0, Math.max(colon, 0)).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();

    let rebuilt: string | null = null;
    if (property === 'color' || property === 'background-color') {
      rebuilt = parseRichTextColour(value);
    } else if (property === 'text-align' && ALIGNMENTS.has(value.toLowerCase())) {
      rebuilt = value.toLowerCase();
    }

    if (rebuilt === null) dropped = true;
    else kept.set(property, rebuilt);
  }

  const css = ['color', 'background-color', 'text-align']
    .filter((property) => kept.has(property))
    .map((property) => `${property}: ${kept.get(property)}`)
    .join('; ');
  return { css, dropped };
}

// --- where a picture sits ------------------------------------------------------

/** The most space a picture may keep on one side. Enough for any layout. */
export const IMAGE_SPACING_MAX = 200;

export interface ImageLayout {
  readonly align: 'left' | 'center' | 'right' | null;
  /** Whether text flows beside the picture. A centred one has no side to flow on. */
  readonly wrap: boolean;
  /** Pixels on each side. */
  readonly spacing: number;
}

type Space = number | 'auto';
const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** `auto` and whole pixels up to the limit. Nothing negative: it would cover its neighbours. */
function spaceOf(token: string): Space | null {
  if (token === 'auto' || token === '0') return token === '0' ? 0 : 'auto';
  const pixels = /^(\d{1,3})px$/.exec(token);
  return pixels && Number(pixels[1]) <= IMAGE_SPACING_MAX ? Number(pixels[1]) : null;
}

const spelt = (space: Space): string => (space === 0 || space === 'auto' ? String(space) : `${space}px`);

/** Four sides in the shortest form that says the same thing. */
function marginFrom([top, right, bottom, left]: readonly Space[]): string {
  const sides = [top!, right!, bottom!, left!].map(spelt);
  if (sides[1] !== sides[3]) return sides.join(' ');
  if (sides[0] !== sides[2]) return sides.slice(0, 3).join(' ');
  return sides[0] === sides[1] ? sides[0]! : sides.slice(0, 2).join(' ');
}

interface ImageBox {
  readonly float: 'left' | 'right' | null;
  readonly block: boolean;
  readonly margin: readonly Space[] | null;
  readonly dropped: boolean;
}

function readImageBox(source: string): ImageBox {
  let float: 'left' | 'right' | null = null;
  let block = false;
  let margin: Space[] | null = null;
  let dropped = false;

  for (const declaration of source.split(';')) {
    if (declaration.trim() === '') continue;
    const colon = declaration.indexOf(':');
    const property = declaration.slice(0, Math.max(colon, 0)).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim().toLowerCase();
    const side = SIDES.findIndex((name) => property === `margin-${name}`);

    if (property === 'float' && (value === 'left' || value === 'right')) float = value;
    else if (property === 'display' && value === 'block') block = true;
    else if (property === 'margin') {
      const spaces = value.split(/ +/).map(spaceOf);
      if (spaces.length > 4 || spaces.includes(null)) dropped = true;
      else {
        const [top, right = top, bottom = top, left = right] = spaces as Space[];
        margin = [top!, right!, bottom!, left!];
      }
    } else if (side !== -1 && spaceOf(value) !== null) {
      margin ??= [0, 0, 0, 0];
      margin[side] = spaceOf(value)!;
    } else dropped = true;
  }
  return { float, block, margin, dropped };
}

/**
 * Rebuilds an image's `style`: `float`, `display: block` and `margin`, and
 * nothing else. The four `margin-*` spellings are read and come out as one.
 */
export function rebuildImageStyle(source: string): StaffStyle {
  const { float, block, margin, dropped } = readImageBox(source);
  const css = [
    // A floated picture is a block already.
    float ? `float: ${float}` : block ? 'display: block' : '',
    margin?.some((space) => space !== 0) ? `margin: ${marginFrom(margin)}` : '',
  ].filter(Boolean).join('; ');
  return { css, dropped };
}

/** The layout a stored picture has, as the person who set it would describe it. */
export function readImageLayout(style: string): ImageLayout {
  const { float, block, margin } = readImageBox(style);
  const [, right = 0, , left = 0] = margin ?? [];
  const spacing = Math.max(0, ...(margin ?? []).map((space) => (space === 'auto' ? 0 : space)));
  if (float) return { align: float, wrap: true, spacing };
  if (!block) return { align: null, wrap: false, spacing };
  const align = left === 'auto' ? (right === 'auto' ? 'center' : 'right') : 'left';
  return { align, wrap: false, spacing };
}

/** The `style` for a layout, already in the spelling the save keeps. */
export function imageStyleFor({ align, wrap, spacing }: ImageLayout): string {
  if (align !== null && align !== 'center' && wrap) {
    return rebuildImageStyle(`float: ${align}; margin: ${spacing}px`).css;
  }
  if (align === null) return rebuildImageStyle(`margin: ${spacing}px`).css;
  const side = (free: boolean) => (free ? 'auto' : `${spacing}px`);
  return rebuildImageStyle(
    `display: block; margin: ${spacing}px ${side(align !== 'right')} ${spacing}px ${side(align !== 'left')}`,
  ).css;
}

// --- video ---------------------------------------------------------------------

/**
 * The embed addresses this platform will frame.
 *
 * Anchored at both ends and matched on the whole string: the host is followed
 * by `/`, so `www.youtube.com@evil.test` and `www.youtube.com.evil.test` are
 * different strings rather than near misses.
 */
const YOUTUBE_EMBED =
  /^https:\/\/(?:www\.)?(youtube|youtube-nocookie)\.com\/embed\/([A-Za-z0-9_-]{6,20})(?:\?([A-Za-z0-9_=&.,%-]*))?$/i;
const VIMEO_EMBED = /^https:\/\/player\.vimeo\.com\/video\/(\d{5,12})(?:\?([A-Za-z0-9_=&.,%-]*))?$/i;

const parameter = (query: string | undefined, name: string, shape: RegExp): string | null => {
  for (const pair of (query ?? '').split('&')) {
    const [key, value] = pair.split('=');
    if (key === name && value !== undefined && shape.test(value)) return value;
  }
  return null;
};

/** The canonical embed address, or null when it is not one we frame. */
export function parseVideoEmbed(src: string): string | null {
  const address = src.trim();

  const youtube = YOUTUBE_EMBED.exec(address);
  if (youtube) {
    const start = parameter(youtube[3], 'start', /^\d{1,6}$/);
    return `https://www.${youtube[1]!.toLowerCase()}.com/embed/${youtube[2]}${start ? `?start=${start}` : ''}`;
  }

  const vimeo = VIMEO_EMBED.exec(address);
  if (vimeo) {
    // An unlisted video does not play without its hash.
    const hash = parameter(vimeo[2], 'h', /^[a-f0-9]{6,20}$/i);
    return `https://player.vimeo.com/video/${vimeo[1]}${hash ? `?h=${hash}` : ''}`;
  }

  return null;
}

/**
 * The embed address for whatever a person pasted: a watch page, a share link,
 * a Shorts link, an embed address, or the whole iframe snippet.
 */
export function videoEmbedFrom(input: string): string | null {
  // Longer than any snippet, and the pattern below would be slow on it.
  if (input.length > ORDINARY_TEXT_MAX) return null;
  // slow-pattern: ORDINARY_TEXT_MAX, checked above.
  const snippet = /<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/i.exec(input);
  const raw = (snippet?.[1] ?? input).trim().replace(/&amp;/g, '&');
  const address = raw.startsWith('//') ? `https:${raw}` : raw;

  const already = parseVideoEmbed(address);
  if (already) return already;

  const watch = /^https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([A-Za-z0-9_-]{6,20})(?:[&#]|$)/i.exec(address);
  const short = /^https?:\/\/(?:youtu\.be|(?:www\.|m\.)?youtube\.com\/(?:shorts|live))\/([A-Za-z0-9_-]{6,20})(?:[?#/]|$)/i.exec(address);
  const id = watch?.[1] ?? short?.[1];
  if (id) {
    const start = /[?&](?:t|start)=(\d{1,6})s?(?:[&#]|$)/.exec(address)?.[1];
    return parseVideoEmbed(`https://www.youtube.com/embed/${id}${start ? `?start=${start}` : ''}`);
  }

  const vimeo = /^https?:\/\/(?:www\.)?vimeo\.com\/(\d{5,12})(?:\/([a-f0-9]{6,20}))?(?:[?#/]|$)/i.exec(address);
  if (vimeo) {
    return parseVideoEmbed(
      `https://player.vimeo.com/video/${vimeo[1]}${vimeo[2] ? `?h=${vimeo[2]}` : ''}`,
    );
  }
  return null;
}

/**
 * What the frame may do, fixed here rather than read from the input.
 *
 * `allow-same-origin` gives the player ITS origin, not the store's: every
 * address above is on somebody else's host, so the pair with `allow-scripts`
 * does not let the frame reach the page around it. No top navigation, no forms.
 */
const SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups';

const dimension = (value: string | undefined, fallback: number): number =>
  value !== undefined && /^[1-9]\d{1,3}$/.test(value.trim()) ? Number(value.trim()) : fallback;

/**
 * The whole iframe, written from its parts. `title` is already escaped by the
 * caller, which owns the escaping rules for this grammar.
 */
export function buildVideoEmbed(input: {
  readonly src: string;
  readonly title: string;
  readonly width?: string;
  readonly height?: string;
}): string | null {
  const src = parseVideoEmbed(input.src);
  if (!src) return null;
  return (
    `<iframe src="${src}" title="${input.title || 'Video'}"` +
    ` width="${dimension(input.width, 560)}" height="${dimension(input.height, 315)}"` +
    ` loading="lazy" referrerpolicy="strict-origin-when-cross-origin"` +
    ` sandbox="${SANDBOX}" allowfullscreen=""></iframe>`
  );
}

/** What keeps a video inside its column, whatever the theme says about one. */
const VIDEO_FILE_STYLE = 'max-width: 100%; height: auto';

/**
 * A video file as a player: always with controls, never playing by itself.
 *
 * Written whole, like the frame above, so nothing an author adds (`autoplay`,
 * `loop`, a handler) can come through. Every value is already checked and
 * escaped by the caller. The size is only kept as a pair: it reserves the space,
 * and a cover of another shape does not change it.
 */
export function buildVideoFile(input: {
  readonly src: string;
  readonly poster: string | null;
  readonly title: string;
  readonly width?: string;
  readonly height?: string;
}): string {
  const width = dimension(input.width, 0);
  const height = dimension(input.height, 0);
  return (
    `<video src="${input.src}"${input.poster ? ` poster="${input.poster}"` : ''}` +
    ` title="${input.title || 'Video'}"` +
    (width && height ? ` width="${width}" height="${height}"` : '') +
    ` controls="" preload="metadata" playsinline=""` +
    ` style="${VIDEO_FILE_STYLE}${width && height ? `; aspect-ratio: ${width} / ${height}` : ''}"></video>`
  );
}
