/**
 * Core · media/video-privacy.ts
 * Where an MP4 or MOV says who recorded it, where, and with what.
 *
 * A phone writes its position into notes beside the index, and some cameras
 * record it all the way through in a track of its own. Both are written over in
 * place, with nothing moved and nothing encoded again. Turning, colour and
 * sound are described elsewhere and stay.
 *
 * Only the index is read into memory, and only so much of it: the size it
 * states is the sender's. Captions stay, because they are content.
 * WebM is not read here: see the files module's README.
 * Layer: core (pure; the bytes come from the caller).
 */

import { inOrder, type Patch } from './patches';

/** Part of the file from `from`, shorter when the file ends first. */
export type ReadPart = (from: number, length: number) => Promise<Buffer>;

/** An index larger than this belongs to no film that fits the upload limit. */
const INDEX_MAX = 64 * 1024 * 1024;
/** Boxes looked at on one level, and patches made, before giving up. */
const BOXES_MAX = 20_000;
const PATCHES_MAX = 200_000;

const TOP = new Set(['ftyp', 'styp', 'moov', 'moof', 'mdat', 'mfra', 'sidx', 'ssix', 'prft', 'emsg', 'wide', 'pnot']);
/** What belongs to playing the film. Everything else in the index is a note. */
const IN_MOVIE = new Set(['mvhd', 'trak', 'mvex', 'iods', 'pssh', 'clip', 'cmov', 'rmra', 'ctab']);
const IN_TRACK = new Set(['tkhd', 'mdia', 'edts', 'tref', 'load', 'clip', 'matt', 'txas', 'tapt', 'trgr']);
const NOTES = new Set(['udta', 'meta', 'uuid', 'free', 'skip']);
/** Tracks nobody sees or hears: a camera's position, speed and direction. */
const MEASUREMENTS = new Set(['meta', 'mdta', 'camm', 'gpmd']);

interface Box {
  readonly type: string;
  readonly at: number;
  readonly body: number;
  readonly end: number;
}

export function isMovie(mimeType: string): boolean {
  return mimeType === 'video/mp4' || mimeType === 'video/quicktime';
}

/** One box, or null when what stands there is not one. `end` never leaves its parent. */
function boxAt(header: Buffer, offset: number, at: number, limit: number): Box | null {
  if (offset + 8 > header.length) return null;
  const type = header.toString('latin1', offset + 4, offset + 8);
  if (!/^[\x20-\x7e\xa9]{4}$/.test(type)) return null;
  let size = header.readUInt32BE(offset);
  let head = 8;
  if (size === 1) {
    if (offset + 16 > header.length) return null;
    size = Number(header.readBigUInt64BE(offset + 8));
    head = 16;
  } else if (size === 0) size = limit - at;
  if (size < head) return null;
  return { type, at, body: at + head, end: Math.min(at + size, limit) };
}

/** Empties a box and calls it unused, which every player skips. */
const blank = (box: Box): Patch[] => [
  { from: box.at + 4, to: box.at + 8, bytes: Buffer.from('free') },
  { from: box.body, to: box.end },
];

/**
 * What to write over, in order; null when the index is too large to check.
 *
 * Whatever follows a box that cannot be read is written over too. A player
 * stops there as well, so nothing that plays is lost.
 */
export async function privatePartsOfVideo(read: ReadPart, size: number): Promise<readonly Patch[] | null> {
  const patches: Patch[] = [];
  const media: Box[] = [];
  const indexes: Buffer[] = [];
  let at = 0;
  for (let count = 0; at < size; count += 1) {
    if (count >= BOXES_MAX) return null;
    const box = boxAt(await read(at, 16), 0, at, size);
    if (!box) {
      patches.push({ from: at, to: size });
      break;
    }
    if (box.type === 'mdat') media.push(box);
    else if (box.type === 'moov') {
      if (box.end - box.at > INDEX_MAX) return null;
      const index = await read(box.at, box.end - box.at);
      indexes.push(index);
      for (const patch of notesInMovie(index, box.at)) patches.push(patch);
    } else if (!TOP.has(box.type)) patches.push(...blank(box));
    at = box.end;
  }
  for (const index of indexes) {
    for (const extent of measurements(index)) {
      // Only ever inside the film's own data, whatever the index claims.
      for (const box of media) {
        const from = Math.max(extent.from, box.body);
        const to = Math.min(extent.to, box.end);
        if (from < to) patches.push({ from, to });
      }
      if (patches.length > PATCHES_MAX) return null;
    }
  }
  return inOrder(patches);
}

function childrenOf(buffer: Buffer, from: number, to: number): { readonly boxes: readonly Box[]; readonly rest: number } {
  const boxes: Box[] = [];
  let at = from;
  while (at < to && boxes.length < BOXES_MAX) {
    const box = boxAt(buffer, at, at, to);
    if (!box) break;
    boxes.push(box);
    at = box.end;
  }
  return { boxes, rest: at };
}

/** The notes in an index that starts `base` bytes into the file. */
export function notesInMovie(index: Buffer, base: number): Patch[] {
  const patches: Patch[] = [];
  const root = boxAt(index, 0, 0, index.length);
  if (!root) return patches;
  const drop = (box: Box) => patches.push(...blank(box));
  const visit = (parent: Box, keeps: (type: string) => boolean, into: (box: Box) => void) => {
    const { boxes, rest } = childrenOf(index, parent.body, parent.end);
    for (const box of boxes) {
      if (keeps(box.type)) into(box);
      else drop(box);
    }
    if (rest < parent.end) patches.push({ from: rest, to: parent.end });
  };
  const inside = (type: string) => !NOTES.has(type);
  visit(root, (type) => IN_MOVIE.has(type), (box) => {
    if (box.type !== 'trak') return;
    if (MEASUREMENTS.has(handlerOf(index, box))) drop(box);
    else {
      visit(box, (type) => IN_TRACK.has(type), (part) => {
        if (part.type === 'mdia') visit(part, inside, (deeper) => {
          if (deeper.type === 'minf') visit(deeper, inside, () => undefined);
        });
      });
    }
  });
  return patches.map((patch) => ({ ...patch, from: patch.from + base, to: patch.to + base }));
}

function find(index: Buffer, parent: Box, ...path: readonly string[]): Box | null {
  let here: Box | null = parent;
  for (const type of path) {
    here = childrenOf(index, here.body, here.end).boxes.find((box) => box.type === type) ?? null;
    if (!here) return null;
  }
  return here;
}

function handlerOf(index: Buffer, track: Box): string {
  const handler = find(index, track, 'mdia', 'hdlr');
  return handler && handler.end >= handler.body + 12 ? index.toString('latin1', handler.body + 8, handler.body + 12) : '';
}

/** Where the samples of every measuring track lie, one stretch per chunk. */
function* measurements(index: Buffer): Generator<Patch> {
  const root = boxAt(index, 0, 0, index.length);
  if (!root) return;
  for (const track of childrenOf(index, root.body, root.end).boxes) {
    if (track.type !== 'trak' || !MEASUREMENTS.has(handlerOf(index, track))) continue;
    const table = find(index, track, 'mdia', 'minf', 'stbl');
    if (!table) continue;
    const part = (type: string): Buffer | null => {
      const box = find(index, table, type);
      return box && box.end - box.body >= 8 ? index.subarray(box.body, box.end) : null;
    };
    const wide = part('co64');
    const places = wide ?? part('stco');
    const sizes = part('stsz');
    const runs = part('stsc');
    if (!places || !sizes || !runs || sizes.length < 12) continue;

    const step = wide ? 8 : 4;
    const chunks = Math.min(places.readUInt32BE(4), Math.floor((places.length - 8) / step));
    const alike = sizes.readUInt32BE(4);
    const samples = alike > 0 ? sizes.readUInt32BE(8) : Math.min(sizes.readUInt32BE(8), Math.floor((sizes.length - 12) / 4));
    const entries = Math.min(runs.readUInt32BE(4), Math.floor((runs.length - 8) / 12));

    let entry = 0;
    let sample = 0;
    for (let chunk = 0; chunk < chunks && sample < samples; chunk += 1) {
      while (entry + 1 < entries && runs.readUInt32BE(8 + (entry + 1) * 12) <= chunk + 1) entry += 1;
      const inChunk = Math.min(entries > 0 ? runs.readUInt32BE(8 + entry * 12 + 4) : 1, samples - sample);
      let length = 0;
      if (alike > 0) length = alike * inChunk;
      else for (let one = 0; one < inChunk; one += 1) length += sizes.readUInt32BE(12 + (sample + one) * 4);
      sample += inChunk;
      const from = wide ? Number(places.readBigUInt64BE(8 + chunk * 8)) : places.readUInt32BE(8 + chunk * 4);
      yield { from, to: from + length };
    }
  }
}
