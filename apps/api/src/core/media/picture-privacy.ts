/**
 * Core · media/picture-privacy.ts
 * A photograph without what it says about the person who took it.
 *
 * A phone writes its position, its serial number and its owner's name into
 * every picture, with a small copy of the picture as it was before it was
 * cropped. None of it is the picture. It is taken out of the file as it stands,
 * so nothing is encoded again and no quality is lost.
 *
 * Only what is recognised as such a note goes. Whatever else is in the file
 * stays, byte for byte, and where it cannot be read `checked` is false: a
 * position may still be in there. Before anything is written, the parts that
 * draw the picture are found a second time, on their own, and have to be among
 * those that stay (`drawn.ts`).
 *
 * One pass, forwards. Layer: core (pure).
 */

import { crc32 } from 'node:zlib';

import { boxesIn, itemsOf, type Box } from './avif-items';
import { drawnParts, samePicture } from './drawn';
import { inPlace, jpegNotes } from './jpeg-notes';
import { cross, inOrder, onlyZeros, type Patch, type Range } from './patches';
import { shortNote } from './turn';
import { blank, isMovie, kindOf, notesInFilm, notesInMovie } from './video-privacy';
import { shownBy } from './xmp';
import { Unreadable, readable } from './unreadable';

/** A stretch of the original, or bytes that stand in its place. */
type Part = readonly [from: number, to: number] | Buffer;

/** A real picture has a few dozen; a file made to waste time has millions. */
const PARTS_MAX = 20_000;

/** The types that can hold any of it. */
export const PICTURES_WITH_NOTES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'] as const;

export interface CleanPicture {
  /** The same buffer when there was nothing to take out. */
  readonly body: Buffer;
  /** False when a part could not be read, so that a note may still be in it. */
  readonly checked: boolean;
}

/**
 * The picture without its private parts; a film that is in memory as well.
 *
 * `reuse` writes the result into the buffer that was given, which is used up:
 * an upload of 20 MB then needs no second 20 MB. Otherwise the result is
 * compared with the original before it is handed out.
 *
 * Throws only when the server could not do it, which says nothing about the file.
 */
export function withoutPrivateParts(
  mimeType: string,
  body: Buffer,
  { reuse = false }: { readonly reuse?: boolean } = {},
): CleanPicture {
  const found = readable(() => {
    const kept = notesIn(mimeType, body);
    return kept.isWhole(body) || holds(kept.parts, drawnParts(mimeType, body)) ? kept : null;
  }, null);
  if (!found) return { body, checked: false };
  if (found.isWhole(body)) return { body, checked: found.checked };
  const { parts, checked } = found;
  if (!reuse) {
    const clean = Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : body.subarray(...part))));
    return samePicture(mimeType, body, clean) ? { body: clean, checked } : { body, checked: false };
  }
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
  return { body: body.subarray(0, at), checked };
}

/** Whether every one of these stretches is among what stays, in one piece. */
function holds(parts: readonly Part[], ranges: readonly Range[]): boolean {
  const stays = parts.filter((part) => !Buffer.isBuffer(part)) as (readonly [number, number])[];
  let at = 0;
  return ranges.every(({ from, to }) => {
    while (at < stays.length && stays[at]![1] <= from) at += 1;
    return at < stays.length && stays[at]![0] <= from && to <= stays[at]![1];
  });
}

function notesIn(mimeType: string, body: Buffer): Kept {
  if (mimeType === 'image/jpeg') return jpeg(body);
  if (mimeType === 'image/png') return png(body);
  if (mimeType === 'image/webp') return webp(body);
  if (mimeType === 'image/gif') return gif(body);
  if (mimeType === 'image/avif') return avif(body);
  if (isMovie(mimeType)) {
    const { patches, checked } = notesInFilm(body, true);
    return Kept.patched(body, patches, checked);
  }
  return Kept.all(body);
}

class Kept {
  readonly parts: Part[] = [];
  checked = true;

  static all(body: Buffer): Kept {
    const kept = new Kept();
    kept.keep(0, body.length);
    return kept;
  }

  keep(from: number, to: number): void {
    const last = this.parts.at(-1);
    if (last && !Buffer.isBuffer(last) && last[1] === from) this.parts[this.parts.length - 1] = [last[0], to];
    else if (to > from) this.put([from, to]);
  }

  /** Stays, without anybody here knowing what it is. */
  leave(body: Buffer, from: number, to = body.length): void {
    if (!onlyZeros(body.subarray(from, to))) this.checked = false;
    this.keep(from, to);
  }

  put(part: Part): void {
    if (this.parts.length >= PARTS_MAX) throw new Unreadable('Too many parts.');
    this.parts.push(part);
  }

  isWhole(body: Buffer): boolean {
    const [only, more] = this.parts;
    return more === undefined && only !== undefined && !Buffer.isBuffer(only) && only[0] === 0 && only[1] === body.length;
  }

  /** The file up to `length` with these written over it where they stand. */
  static patched(body: Buffer, patches: readonly Patch[], checked: boolean, length = body.length): Kept {
    const kept = new Kept();
    kept.checked = checked;
    let at = 0;
    for (const patch of inOrder(patches)) {
      const to = Math.min(patch.to, length);
      if (patch.from >= to) break;
      const bytes = (patch.bytes ?? Buffer.alloc(to - patch.from)).subarray(0, to - patch.from);
      if (bytes.equals(body.subarray(patch.from, to))) continue;
      kept.keep(at, patch.from);
      kept.put(bytes);
      at = to;
    }
    kept.keep(at, length);
    return kept;
  }
}

// --- JPEG -----------------------------------------------------------------------

function jpeg(body: Buffer): Kept {
  const { notes, tail, end, checked } = jpegNotes(body);
  // Other pictures and films behind this one are found by their distance from
  // its start. With one there, nothing may move.
  if (tail) return Kept.patched(body, [...notes.flatMap(inPlace), ...tail.patches], checked, tail.end);
  const kept = new Kept();
  kept.checked = checked;
  let at = 0;
  for (const { from, to, instead } of notes) {
    kept.keep(at, from);
    if (instead) kept.put(instead);
    at = to;
  }
  kept.keep(at, end);
  return kept;
}

// --- PNG ------------------------------------------------------------------------

const PNG_KNOWN = new Set([
  'IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'mDCv', 'cLLi',
  'bKGD', 'hIST', 'pHYs', 'sPLT', 'acTL', 'fcTL', 'fdAT', 'tIME', 'iDOT', 'oFFs', 'sTER',
]);
/** Words about the picture, and content credentials, which name its maker. */
const PNG_NOTES = new Set(['tEXt', 'zTXt', 'iTXt', 'caBX']);

function png(body: Buffer): Kept {
  const kept = new Kept();
  kept.keep(0, 8);
  let at = 8;
  while (at + 12 <= body.length) {
    const type = body.toString('latin1', at + 4, at + 8);
    const end = at + 12 + body.readUInt32BE(at);
    // Cut short, or damaged.
    if (end > body.length) break;
    const whole = () => crc32(body.subarray(at + 4, end - 4)) === body.readUInt32BE(end - 4);
    const turned = type === 'eXIf' ? shortNote(body.subarray(at + 8, end - 4)) : null;
    if (PNG_KNOWN.has(type)) kept.keep(at, end);
    else if (!(PNG_NOTES.has(type) || (type === 'eXIf' && turned !== null)) || !whole()) kept.leave(body, at, end);
    else if (Buffer.isBuffer(turned)) {
      const chunk = Buffer.concat([Buffer.alloc(4), Buffer.from('eXIf'), turned, Buffer.alloc(4)]);
      chunk.writeUInt32BE(turned.length, 0);
      chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
      if (chunk.equals(body.subarray(at, end))) kept.keep(at, end);
      else kept.put(chunk);
    }
    at = end;
    if (type === 'IEND') break;
  }
  if (at < body.length) kept.leave(body, at);
  return kept;
}

// --- WebP -----------------------------------------------------------------------

const WEBP_KNOWN = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
const HAS_EXIF = 0x08;
const HAS_XMP = 0x04;
/** What holds notes, and what the header says when one is there. */
const WEBP_NOTES: Readonly<Record<string, number>> = { EXIF: HAS_EXIF, 'XMP ': HAS_XMP, C2PA: 0 };

function webp(body: Buffer): Kept {
  const kept = new Kept();
  const riff = Buffer.from(body.subarray(0, 12));
  kept.put(riff);
  const stated = riff.readUInt32LE(4);
  const limit = Math.min(8 + stated, body.length);
  let flags: Buffer | null = null;
  let removed = 0;
  let gone = 0;
  let still = 0;
  /** A note whose length is wrong ends in the middle of something else. */
  const followed = (end: number) => end === limit ||
    (end + 8 <= limit && /^[\x20-\x7e]{4}$/.test(body.toString('latin1', end, end + 4)) && end + 8 + body.readUInt32LE(end + 4) <= limit);
  let at = 12;
  while (at + 8 <= limit) {
    const type = body.toString('latin1', at, at + 4);
    const size = body.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (end > limit) break;
    const chunk = body.subarray(at + 8, at + 8 + size);
    const stays = (says: number) => {
      kept.leave(body, at, end);
      still |= says;
    };
    if (type === 'VP8X' && size >= 10 && !flags) {
      flags = Buffer.from(body.subarray(at, end));
      kept.put(flags);
    } else if (WEBP_KNOWN.has(type)) {
      if (type === 'ANMF' && !knownInside(chunk)) kept.checked = false;
      kept.keep(at, end);
    } else if (WEBP_NOTES[type] !== undefined && !followed(end)) stays(WEBP_NOTES[type]);
    else if (type === 'EXIF') {
      const note = shortNote(chunk);
      if (note === null) stays(HAS_EXIF);
      else {
        gone |= HAS_EXIF;
        if (Buffer.isBuffer(note)) {
          const small = Buffer.concat([Buffer.from('EXIF\0\0\0\0', 'latin1'), note]);
          small.writeUInt32LE(note.length, 4);
          kept.put(small);
          removed -= small.length;
          still |= HAS_EXIF;
        }
        removed += end - at;
      }
    } else if (type === 'XMP ') {
      const shown = shownBy(chunk);
      if (shown === 'none') {
        removed += end - at;
        gone |= HAS_XMP;
      } else if (shown === null) stays(HAS_XMP);
      else {
        kept.keep(at, at + 8);
        kept.put(shown);
        kept.keep(at + 8 + size, end);
        still |= HAS_XMP;
      }
    } else if (type === 'C2PA') removed += end - at;
    else stays(0);
    at = end;
  }
  if (at < body.length) kept.leave(body, at);
  if (flags) flags[8] = flags[8]! & ~(gone & ~still);
  riff.writeUInt32LE(stated - removed, 4);
  return kept.parts.every(unmoved(body)) ? withDoubt(Kept.all(body), kept.checked) : kept;
}

function withDoubt(kept: Kept, checked: boolean): Kept {
  kept.checked = checked;
  return kept;
}

/** Its headers are written anew either way, so an unchanged file is recognised here. */
function unmoved(body: Buffer): (part: Part, index: number, parts: readonly Part[]) => boolean {
  let at = 0;
  return (part, index, parts) => {
    const from = at;
    at += Buffer.isBuffer(part) ? part.length : part[1] - part[0];
    if (index === parts.length - 1 && at !== body.length) return false;
    return Buffer.isBuffer(part) ? part.equals(body.subarray(from, at)) : part[0] === from;
  };
}

/** One picture of an animation may carry chunks of its own. */
function knownInside(frame: Buffer): boolean {
  for (let at = 16; at + 8 <= frame.length; ) {
    if (!WEBP_KNOWN.has(frame.toString('latin1', at, at + 4))) return false;
    const size = frame.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  return true;
}

// --- GIF ------------------------------------------------------------------------

/** How often it repeats, and its colours. */
const GIF_KNOWN = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0', 'ICCRGBG1012']);
const GIF_NOTES = new Set(['XMP DataXMP', 'MGK8BIM0000', 'MGKIPTC0000', 'C2PA_GIF\x01\0\0']);

/** Whether these short blocks hold words. One that ran on into a picture does not. */
function isText(body: Buffer, from: number): boolean {
  for (let at = from; body[at] !== 0; at += body[at]! + 1) {
    for (let byte = at + 1; byte <= at + body[at]!; byte += 1) {
      const code = body[byte]!;
      // Some programs end the words with a zero.
      if ((code < 32 && code !== 0 && (code < 9 || code > 13)) || code === 127) return false;
    }
  }
  return true;
}

/**
 * A block does not say how long it is, so a note without an end goes on into the
 * picture behind it. Nothing is taken out unless the file was followed to its
 * very end, with a picture on the way.
 */
function gif(body: Buffer): Kept {
  const kept = new Kept();
  const colours = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  /** Past a chain of short blocks, which ends with an empty one; past the file when it does not. */
  const past = (from: number): number => {
    let at = from;
    while (at < body.length && body[at] !== 0) at += body[at]! + 1;
    return at + 1;
  };
  let at = Math.min(13 + colours(body[10] ?? 0), body.length);
  kept.keep(0, at);
  let ended = false;
  let shows = false;
  while (at < body.length) {
    const kind = body[at];
    if (kind === 0x3b) {
      kept.keep(at, at + 1);
      at += 1;
      ended = true;
      break;
    }
    if (kind !== 0x2c && kind !== 0x21) break;
    const picture = kind === 0x2c;
    shows ||= picture;
    const end = past(picture ? at + 11 + colours(body[at + 9] ?? 0) : at + 2);
    if (end > body.length) break;
    const label = body[at + 1];
    const application = !picture && label === 0xff ? body.toString('latin1', at + 3, at + 14) : '';
    if (picture || label === 0xf9 || label === 0x01 || GIF_KNOWN.has(application)) kept.keep(at, end);
    else if (label === 0xfe && !isText(body, at + 2)) return withDoubt(Kept.all(body), false);
    else if (label !== 0xfe && !GIF_NOTES.has(application)) kept.leave(body, at, end);
    at = end;
  }
  if (!ended || !shows || !onlyZeros(body.subarray(at))) return withDoubt(Kept.all(body), false);
  kept.keep(at, body.length);
  return kept;
}

// --- AVIF -----------------------------------------------------------------------

const AVIF_KNOWN = new Set(['ftyp', 'mdat', 'moof', 'styp', 'sidx']);
const META_KNOWN = new Set(['hdlr', 'pitm', 'iinf', 'iloc', 'iref', 'iprp', 'idat', 'dinf', 'grpl', 'ipro']);

/**
 * An AVIF names its parts by where they lie, so nothing is cut out of it: the
 * notes and the small copies are written over where they stand. Which way is up
 * is a property of the picture itself here, and stays with it.
 */
function avif(body: Buffer): Kept {
  const patches: Patch[] = [];
  let checked = true;
  let read = false;
  const other = (box: Box) => {
    const kind = kindOf(box.type, body.subarray(box.body, box.end));
    if (kind === 'note') patches.push(...blank(box));
    else if (kind === 'unknown') checked = false;
  };
  for (const box of boxesIn(body, 0, body.length)) {
    if (box.type === 'meta') {
      const parts = boxesIn(body, box.body + 4, box.end);
      for (const part of parts) if (!META_KNOWN.has(part.type)) other(part);
      const items = itemsOf(body, parts);
      if (cross(items.notes, items.pictures)) throw new Unreadable('A note that is also the picture.');
      patches.push(...items.notes);
      if (!items.checked) checked = false;
      read = true;
    } else if (box.type === 'moov') {
      const film = notesInMovie(body.subarray(box.at, box.end), box.at);
      patches.push(...film.patches);
      if (!film.checked) checked = false;
    } else if (!AVIF_KNOWN.has(box.type)) other(box);
  }
  return Kept.patched(body, patches, checked && read);
}
