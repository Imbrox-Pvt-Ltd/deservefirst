/**
 * Core · media/avif-items.ts
 * Which stretches of an AVIF are its picture, and which are notes about it.
 *
 * The file lists its items and says where each lies. A note is written over
 * there; one whose place cannot be followed makes the whole file unreadable
 * here, and it is left alone.
 * Layer: core (pure).
 */

import type { Patch, Range } from './patches';
import { shownBy } from './xmp';
import { Unreadable } from './unreadable';

const BOXES_MAX = 20_000;

export interface Box {
  readonly type: string;
  readonly at: number;
  readonly body: number;
  readonly end: number;
}

export function boxesIn(body: Buffer, from: number, to: number): readonly Box[] {
  const boxes: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = body.readUInt32BE(at);
    const wide = size === 1;
    if (wide) size = Number(body.readBigUInt64BE(at + 8));
    if (size === 0) size = to - at;
    if (size < (wide ? 16 : 8) || at + size > to || boxes.length >= BOXES_MAX) throw new Unreadable('Not a box.');
    boxes.push({ type: body.toString('latin1', at + 4, at + 8), at, body: at + (wide ? 16 : 8), end: at + size });
    at += size;
  }
  return boxes;
}

interface Items {
  readonly notes: readonly Patch[];
  /** Where everything lies that is not one of the notes. */
  readonly pictures: readonly Range[];
  readonly checked: boolean;
}

/** The notes and small copies among the items of one `meta` box. */
export function itemsOf(body: Buffer, parts: readonly Box[]): Items {
  const notes: Patch[] = [];
  const pictures: Range[] = [];
  let checked = true;
  const part = (type: string) => parts.find((box) => box.type === type);
  const items = part('iinf');
  const places = part('iloc');
  if (!items || !places) throw new Unreadable('No picture in it.');
  const unwanted = new Map<number, string>();
  const list = items.body + (body[items.body] === 0 ? 6 : 8);
  for (const entry of boxesIn(body, list, items.end)) {
    const version = body[entry.body]!;
    if (entry.type !== 'infe' || version < 2) throw new Unreadable('An entry of an unknown kind.');
    const wide = version > 2;
    const id = wide ? body.readUInt32BE(entry.body + 4) : body.readUInt16BE(entry.body + 4);
    const type = body.toString('latin1', entry.body + (wide ? 10 : 8), entry.body + (wide ? 14 : 12));
    const says = body.toString('latin1', entry.body + (wide ? 14 : 12), entry.end);
    if (type === 'Exif') unwanted.set(id, type);
    else if (type === 'mime' && says.includes('application/rdf+xml')) unwanted.set(id, type);
    else if (type === 'mime' || type === 'uri ') checked = false;
  }
  const links = part('iref');
  if (links) {
    const wide = body[links.body] !== 0;
    for (const link of boxesIn(body, links.body + 4, links.end)) {
      if (link.type === 'thmb') unwanted.set(wide ? body.readUInt32BE(link.body) : body.readUInt16BE(link.body), 'thmb');
    }
  }

  const store = part('idat');
  const extents = [...extentsOf(body, places)];
  for (const { id, from, length, inside } of extents) {
    if (length === 0 || inside > 1 || (inside === 1 && !store)) {
      if (unwanted.has(id)) throw new Unreadable('A place that cannot be followed.');
      continue;
    }
    const start = inside === 1 ? store!.body + from : from;
    const range = { from: start, to: start + length };
    const type = unwanted.get(id);
    if (!type) {
      pictures.push(range);
      continue;
    }
    if (range.to > body.length) throw new Unreadable('A place outside the file.');
    if (type === 'mime') {
      const alone = extents.filter((extent) => extent.id === id).length === 1;
      const shown = alone ? shownBy(body.subarray(range.from, range.to)) : null;
      if (shown === null) checked = false;
      else notes.push(shown === 'none' ? range : { ...range, bytes: shown });
    // An empty note rather than none: a reader may insist that it is one.
    } else if (type === 'Exif' && length >= 18) {
      notes.push({ from: start, to: start + 18, bytes: Buffer.from('\0\0\0\0MM\0*\0\0\0\x08\0\0\0\0\0\0', 'latin1') });
      notes.push({ from: start + 18, to: start + length });
    } else notes.push(range);
  }
  return { notes, pictures, checked };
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
    if (at + bytes > box.end) throw new Unreadable('Past its end.');
    const value = bytes === 8 ? Number(body.readBigUInt64BE(at)) : body.readUIntBE(at, bytes);
    at += bytes;
    return value;
  };
  const widths = number(2);
  const [offsetBytes, lengthBytes, baseBytes] = [widths >> 12, (widths >> 8) & 15, (widths >> 4) & 15];
  const indexBytes = version > 0 ? widths & 15 : 0;
  if ([offsetBytes, lengthBytes, baseBytes, indexBytes].some((bytes) => ![0, 4, 8].includes(bytes))) throw new Unreadable('Unknown widths.');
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
