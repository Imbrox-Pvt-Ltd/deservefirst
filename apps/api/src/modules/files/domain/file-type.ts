/**
 * Files · domain/file-type.ts
 * What a file IS, read from its bytes.
 *
 * The browser's `type` is a guess from the extension and the extension is
 * whatever somebody typed, so neither decides anything here. A page renamed to
 * `photo.png` has no PNG signature and is refused; a JPEG called `photo.png`
 * is stored and served as the JPEG it is.
 *
 * Text has no signature, so it is the one kind that needs the name as well:
 * UTF-8 with no NUL, under an extension this library serves as plain text, and
 * not a page. Layer: domain.
 */

/** The one extension each accepted type is stored under. */
export const EXTENSION_BY_TYPE: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
};

const ALIASES: Readonly<Record<string, readonly string[]>> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'video/mp4': ['mp4', 'm4v'],
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

const MP4_BRANDS = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'dash', 'MSNV'];

/** Text a browser would treat as a page if anything ever let it. */
const MARKUP = /^<(?:!doctype\s+html|html|head|body|script|iframe|meta|link|style)\b/i;
const SVG = /^<(?:svg:)?svg[\s>/]/i;

/**
 * How far in the first tag may start. Of 9,700 drawings on one computer the
 * furthest started at 333; this leaves room for a whole licence in a comment.
 */
export const PROLOGUE_MAX = 64 * 1024;

const SPACE = /\s*/y;
const SVG_DOCTYPE = /<!doctype\s+svg/iy;
/** Whatever opens here, and the word after it: `<!doctype svg`, `<html>`. */
const OPENING = /<[^\s>]*\s*[^\s>]*/y;

/**
 * The first real tag onwards, past the prologue, comments and doctype; empty
 * when it never comes, null when what comes first is not worth reading on.
 *
 * One pass that only moves forward and stops at PROLOGUE_MAX, because this
 * reads whatever a stranger uploads while everybody else waits. A drawing has
 * one doctype, so a second is refused.
 */
function fromFirstTag(text: string): string | null {
  const start = text.slice(0, PROLOGUE_MAX);
  /** Never found: the text ended, or only the part of it read here did. */
  const missing = start.length < text.length ? null : '';
  let at = 0;
  let doctypes = 0;
  const past = (end: string): boolean => {
    const found = start.indexOf(end, at);
    at = found + end.length;
    return found !== -1;
  };

  for (;;) {
    SPACE.lastIndex = at;
    SPACE.test(start);
    at = SPACE.lastIndex;
    if (at === start.length) return missing;

    if (start.startsWith('<!--', at)) {
      if (!past('-->')) return missing;
      continue;
    }
    if (start.startsWith('<?', at)) {
      if (!past('?>')) return missing;
      continue;
    }
    // Cut off in the middle, it could be anything.
    OPENING.lastIndex = at;
    if (missing === null && OPENING.test(start) && OPENING.lastIndex === start.length) return null;

    SVG_DOCTYPE.lastIndex = at;
    if (!SVG_DOCTYPE.test(start)) return text.slice(at);
    doctypes += 1;
    if (doctypes > 1) return null;
    while (at < start.length && start[at] !== '[' && start[at] !== '>') at += 1;
    if (start[at] === '[' && !past(']')) return null;
    if (!past('>')) return missing;
  }
}

/** The body as text, or null when it is not UTF-8 text. */
export function asText(body: Buffer): string | null {
  if (body.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return null;
  }
}

/** A phone's HEIC photo: recognised so the refusal can say what to do. */
export function isHeic(body: Buffer): boolean {
  return (
    body.toString('latin1', 4, 8) === 'ftyp' &&
    /^(?:hei[cxsm]|hev[cxsm]|mif1|msf1)$/.test(body.toString('latin1', 8, 12)) &&
    !body.subarray(8, 64).includes('avif')
  );
}

/** The type of these bytes, or null for anything the library does not take. */
export function detectType(body: Buffer, name: string): string | null {
  const ascii = (from: number, to: number) => body.toString('latin1', from, to);

  if (body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 5) === '%PDF-') return 'application/pdf';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (brand === 'avif' || brand === 'avis' || (brand === 'mif1' && body.subarray(8, 64).includes('avif'))) return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    return MP4_BRANDS.includes(brand) ? 'video/mp4' : null;
  }
  if (body.length > 4 && body.readUInt32BE(0) === 0x1a45dfa3) {
    return body.subarray(0, 64).includes('webm') ? 'video/webm' : null;
  }
  if (ascii(0, 3) === 'ID3') return 'audio/mpeg';
  // An MPEG audio frame: eleven sync bits, then a layer that is not reserved.
  if (body.length > 2 && body[0] === 0xff && (body[1]! & 0xe0) === 0xe0 && (body[1]! & 0x06) !== 0) {
    return 'audio/mpeg';
  }

  const text = asText(body);
  if (text === null) return null;
  const visible = fromFirstTag(text);
  if (visible === null) return null;
  if (SVG.test(visible)) return 'image/svg+xml';
  if (MARKUP.test(visible)) return null;

  const extension = extensionOf(name);
  if (extension === 'csv') return 'text/csv';
  return extension === 'txt' || extension === '' ? 'text/plain' : null;
}

/** The name with an extension that tells the truth about the bytes. */
export function nameForType(name: string, mimeType: string): string {
  const trimmed = name.trim().replace(/^.*[\\/]/, '');
  const wanted = EXTENSION_BY_TYPE[mimeType];
  if (!wanted || trimmed === '') return trimmed;
  const accepted = ALIASES[mimeType] ?? [wanted];
  const current = extensionOf(trimmed);
  if (accepted.includes(current)) return trimmed;
  // Only a known extension is replaced: `report.v2` is a name, not a type.
  const known = [...Object.values(EXTENSION_BY_TYPE), 'jpeg', 'm4v'].includes(current);
  return `${known ? trimmed.slice(0, trimmed.lastIndexOf('.')) : trimmed}.${wanted}`;
}
