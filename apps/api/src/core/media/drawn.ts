/**
 * Core · media/drawn.ts
 * The parts of a picture's file that draw it.
 *
 * Found without asking what the cleaning thinks is a note, so that the two can
 * disagree. When they do, the file is left alone.
 * Layer: core (pure).
 */

import { boxesIn, itemsOf } from './avif-items';
import type { Range } from './patches';
import { isMovie, notesInFilm } from './video-privacy';

/** In order; throws when the file cannot be followed. */
export function drawnParts(mimeType: string, body: Buffer): readonly Range[] {
  if (mimeType === 'image/jpeg') return jpeg(body);
  if (mimeType === 'image/png') return png(body);
  if (mimeType === 'image/webp') return webp(body);
  if (mimeType === 'image/gif') return gif(body);
  if (mimeType === 'image/avif') return avif(body);
  if (isMovie(mimeType)) return notesInFilm(body, true).played;
  return [{ from: 0, to: body.length }];
}

/** Whether both files draw the same, by comparing every byte that draws. */
export function samePicture(mimeType: string, before: Buffer, after: Buffer): boolean {
  const [a, b] = [drawnParts(mimeType, before), drawnParts(mimeType, after)];
  const long = (ranges: readonly Range[]) => ranges.reduce((sum, { from, to }) => sum + to - from, 0);
  if (long(a) !== long(b)) return false;
  let j = 0;
  let from = b[0]?.from ?? 0;
  for (const range of a) {
    for (let at = range.from; at < range.to; ) {
      while (from >= b[j]!.to) from = b[(j += 1)]!.from;
      const length = Math.min(range.to - at, b[j]!.to - from);
      if (before.compare(after, from, from + length, at, at + length) !== 0) return false;
      at += length;
      from += length;
    }
  }
  return true;
}

function jpeg(body: Buffer): readonly Range[] {
  const out: Range[] = [];
  for (let at = 2; at + 4 <= body.length; ) {
    const marker = body.indexOf(0xff, at);
    if (marker < 0 || marker + 1 >= body.length) break;
    const kind = body[marker + 1]!;
    if (kind === 0xff || kind < 0xc0 || (kind >= 0xd0 && kind <= 0xd8)) {
      at = marker + (kind === 0xff ? 1 : 2);
      continue;
    }
    if (kind === 0xd9 || marker + 4 > body.length) break;
    let end = Math.min(marker + 2 + body.readUInt16BE(marker + 2), body.length);
    // Its data goes on to the next marker that is neither stuffing nor a restart.
    if (kind === 0xda) {
      for (let next = body.indexOf(0xff, end); ; next = body.indexOf(0xff, next + 1)) {
        const after = next < 0 ? undefined : body[next + 1];
        end = after === undefined ? body.length : next;
        if (after === undefined || !(after === 0 || after === 0xff || (after >= 0xd0 && after <= 0xd7))) break;
      }
    }
    const colours = kind === 0xe2 && body.toString('latin1', marker + 4, marker + 16) === 'ICC_PROFILE\0';
    const inks = kind === 0xee && body.toString('latin1', marker + 4, marker + 9) === 'Adobe';
    if ((kind < 0xe0 || colours || inks) && end > marker) out.push({ from: marker, to: end });
    at = Math.max(end, marker + 2);
  }
  return out;
}

const PNG_DRAWS = new Set(['tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'pHYs', 'acTL', 'fcTL', 'fdAT']);

function png(body: Buffer): readonly Range[] {
  const out: Range[] = [];
  for (let at = 8; at + 8 <= body.length; ) {
    const type = body.toString('latin1', at + 4, at + 8);
    const end = Math.min(at + 12 + body.readUInt32BE(at), body.length);
    // A capital first says that nobody can draw it without this.
    if (/^[A-Z]/.test(type) || PNG_DRAWS.has(type)) out.push({ from: at, to: end });
    if (type === 'IEND') break;
    at = end;
  }
  return out;
}

const WEBP_DRAWS = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function webp(body: Buffer): readonly Range[] {
  const out: Range[] = [];
  const limit = Math.min(8 + body.readUInt32LE(4), body.length);
  for (let at = 12; at + 8 <= limit; ) {
    const size = body.readUInt32LE(at + 4);
    const end = Math.min(at + 8 + size + (size % 2), limit);
    if (WEBP_DRAWS.has(body.toString('latin1', at, at + 4))) out.push({ from: at, to: end });
    at = end;
  }
  return out;
}

function gif(body: Buffer): readonly Range[] {
  const table = (flags = 0) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = Math.min(13 + table(body[10]), body.length);
  const out: Range[] = [{ from: 0, to: at }];
  while (at < body.length && (body[at] === 0x2c || body[at] === 0x21)) {
    const from = at;
    const picture = body[at] === 0x2c;
    const draws = picture || body[at + 1] === 0xf9 || body[at + 1] === 0x01;
    at += picture ? 11 + table(body[at + 9]) : 2;
    while (at < body.length && body[at] !== 0) at += body[at]! + 1;
    at = Math.min(at + 1, body.length);
    if (draws) out.push({ from, to: at });
  }
  return out;
}

function avif(body: Buffer): readonly Range[] {
  const out: Range[] = [];
  for (const box of boxesIn(body, 0, body.length)) {
    if (box.type !== 'meta') continue;
    const parts = boxesIn(body, box.body + 4, box.end);
    for (const { type, at, end } of parts) if (type === 'iprp' || type === 'iloc' || type === 'iinf') out.push({ from: at, to: end });
    out.push(...itemsOf(body, parts).pictures.map(({ from, to }) => ({ from, to: Math.min(to, body.length) })));
  }
  return out.filter(({ from, to }) => to > from).sort((a, b) => a.from - b.from);
}
