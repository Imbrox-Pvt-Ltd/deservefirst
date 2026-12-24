/**
 * Core · media/picture-privacy.ts
 * A photograph without what it says about the person who took it.
 *
 * A phone writes its position, its serial number and its owner's name into
 * every picture, with a small copy of the picture as it was before it was
 * cropped. None of it is the picture. It is taken out of the file as it stands,
 * so nothing is encoded again and no quality is lost.
 *
 * What is kept is listed, and everything else goes: a camera maker's own
 * section is dropped without having to be known. The way up and the colour
 * profile are on the list, because without them the picture looks wrong.
 *
 * One pass, forwards. A file that cannot be read to its end is kept as far as
 * it could be, which is as far as a browser draws it.
 * Layer: core (pure).
 */

import { crc32 } from 'node:zlib';

import { inOrder, type Patch } from './patches';
import { notesInMovie } from './video-privacy';

/** A stretch of the original, or bytes that stand in its place. */
type Part = readonly [from: number, to: number] | Buffer;

/** A real picture has a few dozen; a file made to waste time has millions. */
const PARTS_MAX = 20_000;
/** The smallest note that still says which way is up. */
const TURN_BYTES = 26;

/** The types that can hold any of it. */
export const PICTURES_WITH_NOTES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'] as const;

/**
 * The picture without its private parts; the same buffer when it had none, and
 * null when it is not possible to tell.
 *
 * `reuse` writes the result into the buffer that was given, which is used up:
 * an upload of 20 MB then needs no second 20 MB.
 */
export function withoutPrivateParts(
  mimeType: string,
  body: Buffer,
  { reuse = false }: { readonly reuse?: boolean } = {},
): Buffer | null {
  try {
    const parts = partsOf(mimeType, body);
    if (parts.length === 1 && isWhole(parts[0]!, body)) return body;
    if (!reuse) return Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : body.subarray(...part))));
    // Never writes past what has been read: a part put in is no longer than
    // what it stands for.
    let at = 0;
    for (const part of parts) {
      if (Buffer.isBuffer(part)) at += part.copy(body, at);
      else {
        if (part[0] !== at) body.copyWithin(at, part[0], part[1]);
        at += part[1] - part[0];
      }
    }
    return body.subarray(0, at);
  } catch {
    return null;
  }
}

const isWhole = (part: Part, body: Buffer): boolean => !Buffer.isBuffer(part) && part[0] === 0 && part[1] === body.length;

function partsOf(mimeType: string, body: Buffer): readonly Part[] {
  if (mimeType === 'image/jpeg') return jpeg(body);
  if (mimeType === 'image/png') return png(body);
  if (mimeType === 'image/webp') return webp(body);
  if (mimeType === 'image/gif') return gif(body);
  if (mimeType === 'image/avif') return avif(body);
  return [[0, body.length]];
}

class Kept {
  readonly parts: Part[] = [];

  keep(from: number, to: number): void {
    const last = this.parts.at(-1);
    if (last && !Buffer.isBuffer(last) && last[1] === from) this.parts[this.parts.length - 1] = [last[0], to];
    else this.put([from, to]);
  }

  put(part: Part): void {
    if (this.parts.length >= PARTS_MAX) throw new Error('Too many parts.');
    this.parts.push(part);
  }
}

// --- which way is up ----------------------------------------------------------

/** The orientation a camera noted, or 1. */
function turnIn(tiff: Buffer): number {
  const order = tiff.toString('latin1', 0, 2);
  if (tiff.length < 14 || (order !== 'II' && order !== 'MM')) return 1;
  const little = order === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return 1;
  const entries = u16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 10 > tiff.length) return 1;
    if (u16(entry) !== 0x0112) continue;
    const turn = u16(entry + 8);
    return turn >= 1 && turn <= 8 ? turn : 1;
  }
  return 1;
}

/** A note that says which way is up, and nothing else. */
function turnNote(turn: number): Buffer {
  const tiff = Buffer.alloc(TURN_BYTES);
  tiff.write('MM\0*', 0, 'latin1');
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(turn, 18);
  return tiff;
}

const EXIF = 'Exif\0\0';

/** The short note for this one, or null when upright or when it would not fit. */
function shortNote(note: Buffer): Buffer | null {
  const tiff = note.toString('latin1', 0, 6) === EXIF ? note.subarray(6) : note;
  const turn = turnIn(tiff);
  return turn === 1 || tiff.length < TURN_BYTES ? null : turnNote(turn);
}

// --- JPEG -----------------------------------------------------------------------

function jpeg(body: Buffer): readonly Part[] {
  const kept = new Kept();
  kept.keep(0, 2);
  let turned = false;
  let at = 2;
  while (at + 1 < body.length) {
    if (body[at] !== 0xff || body[at + 1] === 0xff) {
      at += 1;
      continue;
    }
    const marker = body[at + 1]!;
    // The end of the picture. Phones put a film or more copies behind it.
    if (marker === 0xd9) {
      kept.keep(at, at + 2);
      break;
    }
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    if (at + 4 > body.length) break;
    const end = at + 2 + body.readUInt16BE(at + 2);
    if (end > body.length) break;
    if (end < at + 4) {
      at += 2;
      continue;
    }

    if (marker === 0xda) {
      let scan = end;
      while (scan + 1 < body.length) {
        if (body[scan] !== 0xff) scan += 1;
        else if (body[scan + 1] === 0 || (body[scan + 1]! >= 0xd0 && body[scan + 1]! <= 0xd7)) scan += 2;
        else if (body[scan + 1] === 0xff) scan += 1;
        else break;
      }
      if (scan + 1 >= body.length) scan = body.length;
      kept.keep(at, scan);
      at = scan;
      continue;
    }

    if (marker < 0xe0) kept.keep(at, end);
    else {
      const says = (words: string) => body.toString('latin1', at + 4, Math.min(at + 4 + words.length, end)) === words;
      if (marker === 0xe0 && says('JFIF\0') && end - at >= 18) {
        // Its small copy of the picture goes; the shape of its dots stays.
        if (end - at === 18 && body[at + 16] === 0 && body[at + 17] === 0) kept.keep(at, end);
        else {
          const plain = Buffer.from(body.subarray(at, at + 18));
          plain.writeUInt16BE(16, 2);
          plain[16] = 0;
          plain[17] = 0;
          kept.put(plain);
        }
      } else if (marker === 0xe1 && !turned && says(EXIF)) {
        const note = shortNote(body.subarray(at + 4, end));
        if (note) {
          turned = true;
          const whole = Buffer.concat([Buffer.from([0xff, 0xe1, 0, 0]), Buffer.from(EXIF, 'latin1'), note]);
          whole.writeUInt16BE(whole.length - 2, 2);
          if (whole.equals(body.subarray(at, end))) kept.keep(at, end);
          else kept.put(whole);
        }
      } else if (marker === 0xe2 && says('ICC_PROFILE\0')) kept.keep(at, end);
      else if (marker === 0xee && says('Adobe') && end - at === 16) kept.keep(at, end);
    }
    at = end;
  }
  return kept.parts;
}

// --- PNG ------------------------------------------------------------------------

const PNG_KEPT = new Set([
  'IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'mDCv', 'cLLi',
  'bKGD', 'hIST', 'pHYs', 'acTL', 'fcTL', 'fdAT',
]);

function png(body: Buffer): readonly Part[] {
  const kept = new Kept();
  kept.keep(0, 8);
  for (let at = 8; at + 8 <= body.length; ) {
    const type = body.toString('latin1', at + 4, at + 8);
    const end = at + 12 + body.readUInt32BE(at);
    if (end > body.length) {
      // Cut short: a browser draws what there is of the picture itself.
      if (type === 'IDAT') kept.keep(at, body.length);
      break;
    }
    if (PNG_KEPT.has(type)) kept.keep(at, end);
    else if (type === 'eXIf') {
      const note = shortNote(body.subarray(at + 8, end - 4));
      if (note) {
        const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from('eXIf'), note, Buffer.alloc(4)]);
        chunk.writeUInt32BE(note.length, 0);
        chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
        if (chunk.equals(body.subarray(at, end))) kept.keep(at, end);
        else kept.put(chunk);
      }
    }
    at = end;
    if (type === 'IEND') break;
  }
  return kept.parts;
}

// --- WebP -----------------------------------------------------------------------

const WEBP_KEPT = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ICCP']);
const HAS_EXIF = 0x08;
const HAS_XMP = 0x04;

function webp(body: Buffer): readonly Part[] {
  const kept = new Kept();
  const riff = Buffer.from(body.subarray(0, 12));
  kept.put(riff);
  let flags: Buffer | null = null;
  let turned = false;
  for (let at = 12; at + 8 <= body.length; ) {
    const type = body.toString('latin1', at, at + 4);
    const size = body.readUInt32LE(at + 4);
    const end = Math.min(at + 8 + size + (size % 2), body.length);
    if (type === 'VP8X' && size >= 10 && end - at >= 18 && !flags) {
      flags = Buffer.from(body.subarray(at, end));
      kept.put(flags);
    } else if (type === 'ANMF') frame(body, at, end, kept);
    else if (WEBP_KEPT.has(type)) kept.keep(at, end);
    else if (type === 'EXIF' && !turned) {
      const note = shortNote(body.subarray(at + 8, Math.min(at + 8 + size, end)));
      if (note) {
        turned = true;
        const chunk = Buffer.concat([Buffer.from('EXIF\0\0\0\0', 'latin1'), note]);
        chunk.writeUInt32LE(note.length, 4);
        kept.put(chunk);
      }
    }
    at = end;
  }
  if (flags) flags[8] = (flags[8]! & ~(HAS_EXIF | HAS_XMP)) | (turned ? HAS_EXIF : 0);
  const length = kept.parts.reduce((sum, part) => sum + (Buffer.isBuffer(part) ? part.length : part[1] - part[0]), 0);
  riff.writeUInt32LE(length - 8, 4);
  return sameAs(body, kept.parts, length);
}

/** One picture of an animation, which may carry chunks of its own. */
function frame(body: Buffer, at: number, end: number, kept: Kept): void {
  const inner = new Kept();
  let length = 16;
  for (let chunk = at + 24; chunk + 8 <= end; ) {
    const size = body.readUInt32LE(chunk + 4);
    const next = Math.min(chunk + 8 + size + (size % 2), end);
    if (WEBP_KEPT.has(body.toString('latin1', chunk, chunk + 4))) {
      inner.keep(chunk, next);
      length += next - chunk;
    }
    chunk = next;
  }
  if (at + 8 + length === end) {
    kept.keep(at, end);
    return;
  }
  const head = Buffer.from(body.subarray(at, at + 24));
  head.writeUInt32LE(length, 4);
  kept.put(head);
  for (const part of inner.parts) kept.put(part);
}

/** Its headers are written anew either way, so an unchanged one is recognised here. */
function sameAs(body: Buffer, parts: readonly Part[], length: number): readonly Part[] {
  if (length !== body.length) return parts;
  let at = 0;
  for (const part of parts) {
    if (Buffer.isBuffer(part)) {
      if (!part.equals(body.subarray(at, at + part.length))) return parts;
      at += part.length;
    } else {
      if (part[0] !== at) return parts;
      at = part[1];
    }
  }
  return [[0, body.length]];
}

// --- GIF ------------------------------------------------------------------------

/** How often it repeats, and its colours. Any other application's notes go. */
const GIF_KEPT = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0', 'ICCRGBG1012']);

function gif(body: Buffer): readonly Part[] {
  const kept = new Kept();
  const colours = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** Past a chain of short blocks, which ends with an empty one. */
  const past = (from: number): number => {
    let at = from;
    while (at < body.length && body[at] !== 0) at += body[at]! + 1;
    return Math.min(at + 1, body.length);
  };
  let at = Math.min(13 + colours(body[10] ?? 0), body.length);
  kept.keep(0, at);
  while (at < body.length) {
    const kind = body[at];
    if (kind === 0x3b) {
      kept.keep(at, at + 1);
      break;
    }
    let end: number;
    if (kind === 0x2c) {
      end = past(at + 11 + colours(body[at + 9] ?? 0));
      kept.keep(at, end);
    } else if (kind === 0x21) {
      const label = body[at + 1];
      end = past(at + 2);
      const application = label === 0xff ? body.toString('latin1', at + 3, at + 14) : '';
      if (label === 0xf9 || label === 0x01 || GIF_KEPT.has(application)) kept.keep(at, end);
    } else break;
    at = end;
  }
  return kept.parts;
}

// --- AVIF -----------------------------------------------------------------------

const AVIF_KEPT = new Set(['ftyp', 'meta', 'mdat', 'moov', 'moof', 'styp', 'sidx']);
const META_KEPT = new Set(['hdlr', 'pitm', 'iinf', 'iloc', 'iref', 'iprp', 'idat', 'dinf', 'grpl', 'ipro']);

/**
 * An AVIF names its parts by where they lie, so nothing is cut out of it: the
 * notes and the small copies are written over where they stand. Which way is up
 * is a property of the picture itself here, and stays with it.
 */
function avif(body: Buffer): readonly Part[] {
  const patches: Patch[] = [];
  let read = false;
  for (const box of boxesIn(body, 0, body.length)) {
    if (box.type === 'meta') {
      patches.push(...notesInItems(body, box));
      read = true;
    } else if (box.type === 'moov') patches.push(...notesInMovie(body.subarray(box.at, box.end), box.at));
    else if (!AVIF_KEPT.has(box.type)) patches.push(...emptied(box));
  }
  if (!read) throw new Error('Not a picture anything can draw.');
  const kept = new Kept();
  let at = 0;
  for (const patch of inOrder(patches)) {
    const bytes = patch.bytes ?? Buffer.alloc(patch.to - patch.from);
    if (bytes.equals(body.subarray(patch.from, patch.to))) continue;
    if (patch.from > at) kept.keep(at, patch.from);
    kept.put(bytes);
    at = patch.to;
  }
  if (at < body.length) kept.keep(at, body.length);
  return kept.parts;
}

interface Box {
  readonly type: string;
  readonly at: number;
  readonly body: number;
  readonly end: number;
}

const emptied = (box: Box): Patch[] => [
  { from: box.at + 4, to: box.at + 8, bytes: Buffer.from('free') },
  { from: box.body, to: box.end },
];

function boxesIn(body: Buffer, from: number, to: number): readonly Box[] {
  const boxes: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = body.readUInt32BE(at);
    const wide = size === 1;
    if (wide) size = Number(body.readBigUInt64BE(at + 8));
    if (size === 0) size = to - at;
    if (size < (wide ? 16 : 8) || at + size > to || boxes.length >= PARTS_MAX) throw new Error('Not a box.');
    boxes.push({ type: body.toString('latin1', at + 4, at + 8), at, body: at + (wide ? 16 : 8), end: at + size });
    at += size;
  }
  return boxes;
}

/** The notes and small copies among the items of one `meta` box. */
function notesInItems(body: Buffer, meta: Box): Patch[] {
  const parts = boxesIn(body, meta.body + 4, meta.end);
  const patches = parts.filter((box) => !META_KEPT.has(box.type)).flatMap(emptied);
  const part = (type: string) => parts.find((box) => box.type === type);

  const items = part('iinf');
  const places = part('iloc');
  if (!items || !places) throw new Error('No picture in it.');
  const unwanted = new Map<number, string>();
  const list = items.body + (body[items.body] === 0 ? 6 : 8);
  for (const entry of boxesIn(body, list, items.end)) {
    const version = body[entry.body]!;
    if (entry.type !== 'infe' || version < 2) throw new Error('An entry of an unknown kind.');
    const wide = version > 2;
    const id = wide ? body.readUInt32BE(entry.body + 4) : body.readUInt16BE(entry.body + 4);
    const type = body.toString('latin1', entry.body + (wide ? 10 : 8), entry.body + (wide ? 14 : 12));
    if (type === 'Exif' || type === 'mime' || type === 'uri ') unwanted.set(id, type);
  }
  const links = part('iref');
  if (links) {
    const wide = body[links.body] !== 0;
    for (const link of boxesIn(body, links.body + 4, links.end)) {
      if (link.type === 'thmb') unwanted.set(wide ? body.readUInt32BE(link.body) : body.readUInt16BE(link.body), 'thmb');
    }
  }
  if (unwanted.size === 0) return patches;

  const store = part('idat');
  for (const { id, from, length, inside } of extentsOf(body, places)) {
    const type = unwanted.get(id);
    if (!type) continue;
    if (length === 0 || inside > 1 || (inside === 1 && !store)) throw new Error('A place that cannot be followed.');
    const start = inside === 1 ? store!.body + from : from;
    if (start + length > body.length) throw new Error('A place outside the file.');
    // An empty note rather than none: a reader may insist that it is one.
    if (type === 'Exif' && length >= 18) {
      patches.push({ from: start, to: start + 18, bytes: Buffer.from('\0\0\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0', 'latin1') });
      patches.push({ from: start + 18, to: start + length });
    } else patches.push({ from: start, to: start + length });
  }
  return patches;
}

interface Extent {
  readonly id: number;
  readonly from: number;
  readonly length: number;
  /** 0: in the file. 1: in the box of small data. Anything else is not followed. */
  readonly inside: number;
}

function* extentsOf(body: Buffer, box: Box): Generator<Extent> {
  const version = body[box.body]!;
  let at = box.body + 4;
  const number = (bytes: number): number => {
    if (bytes === 0) return 0;
    if (at + bytes > box.end) throw new Error('Past its end.');
    const value = bytes === 8 ? Number(body.readBigUInt64BE(at)) : body.readUIntBE(at, bytes);
    at += bytes;
    return value;
  };
  const widths = number(2);
  const [offsetBytes, lengthBytes, baseBytes] = [widths >> 12, (widths >> 8) & 15, (widths >> 4) & 15];
  const indexBytes = version > 0 ? widths & 15 : 0;
  if ([offsetBytes, lengthBytes, baseBytes, indexBytes].some((bytes) => ![0, 4, 8].includes(bytes))) throw new Error('Unknown widths.');
  const count = number(version < 2 ? 2 : 4);
  for (let item = 0; item < count; item += 1) {
    const id = number(version < 2 ? 2 : 4);
    const inside = version > 0 ? number(2) & 15 : 0;
    number(2);
    const base = number(baseBytes);
    const extents = number(2);
    for (let extent = 0; extent < extents; extent += 1) {
      number(indexBytes);
      const from = base + number(offsetBytes);
      yield { id, from, length: number(lengthBytes), inside };
    }
  }
}
