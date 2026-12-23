/**
 * Contracts · rich-text-staff.ts
 * The three things a store's own staff may put in a body that nobody else may:
 * a text colour, an alignment, and a video from a known host.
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
