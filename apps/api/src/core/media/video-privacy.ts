/**
 * Core · media/video-privacy.ts
 * Where an MP4 or MOV says who recorded it, where, and with what.
 *
 * A phone writes its position into notes beside the index, and some cameras
 * record it all the way through in a track of its own. Both are written over in
 * place, with nothing moved and nothing encoded again.
 *
 * Only what is recognised as such a note is touched. Anything else stays as it
 * is, byte for byte, and `checked` is false: a position may be in there. That a
 * part looks useless from here says nothing about what a player does with it.
 *
 * Only the index is read into memory, and only so much of it: the size it
 * states is the sender's. Captions stay, because they are content.
 * WebM is not read here: see the files module's README.
 * Layer: core (pure; the bytes come from the caller).
 */

import { cross, inOrder, onlyZeros, type Patch, type Range } from './patches';

/** Part of the file from `from`, shorter when the file ends first. */
export type ReadPart = (from: number, length: number) => Promise<Buffer>;

export interface FilmNotes {
  /** What to write over, in order. */
  readonly patches: readonly Patch[];
  /** Pictures, sound, captions and what describes them, in order. No patch lies in any of it. */
  readonly played: readonly Range[];
  /** False when a part could not be read, so that a note may still be in it. */
  readonly checked: boolean;
}

/** An index larger than this belongs to no film that fits the upload limit. */
const INDEX_MAX = 64 * 1024 * 1024;
/** Boxes looked at on one level, and stretches collected, before giving up. */
const BOXES_MAX = 20_000;
const RANGES_MAX = 1_000_000;
const PIECE = 1024 * 1024;

const TOP = new Set(['ftyp', 'styp', 'moof', 'mfra', 'sidx', 'ssix', 'prft', 'emsg', 'wide', 'pnot']);
const IN_MOVIE = new Set(['mvhd', 'trak', 'mvex', 'iods', 'pssh', 'clip', 'rmra', 'ctab']);
const IN_TRACK = new Set(['tkhd', 'mdia', 'edts', 'tref', 'load', 'clip', 'matt', 'txas', 'tapt', 'trgr']);
const IN_MEDIA = new Set(['mdhd', 'hdlr', 'minf', 'elng']);
const IN_PARTS = new Set(['vmhd', 'smhd', 'hmhd', 'nmhd', 'sthd', 'gmhd', 'hdlr', 'dinf', 'stbl']);
/** Chapters, how the film repeats, and what its tracks are for. */
const USER_DATA_KEPT = new Set(['chpl', 'LOOP', 'tagc', 'kind']);
/** Tracks nobody sees or hears: a camera's position, speed and direction. */
const MEASUREMENTS = new Set(['meta', 'mdta', 'camm', 'gpmd']);
const PLAYED = new Set(['vide', 'soun', 'text', 'sbtl', 'subt', 'clcp', 'subp', 'tmcd', 'hint', 'auxv', 'pict', 'odsm', 'sdsm']);

/** Boxes named by a number. XMP, two makers' notes, and content credentials. */
const NOTE_IDS = new Set([
  'be7acfcb97a942e89c71999491e3afac', '55534d5421d24fcebb88695cfac9c740', '85c0b687820f11e08111f4ce462b6a48',
  'd8fec3d61b0e483c92975828877ec481',
]);
/** How a film all around the viewer is shown, a profile, and a key. */
const HARMLESS_IDS = new Set([
  'ffcc8263f8554a938814587a02521fdd', '50524f4621d24fcebb88695cfac9c740', 'd08a4f1810f34a82b6c832d8aba183d3',
]);

export interface Box {
  readonly type: string;
  readonly at: number;
  readonly body: number;
  readonly end: number;
  /** It states more than there is, or no end at all. */
  readonly over: boolean;
}

export function isMovie(mimeType: string): boolean {
  return mimeType === 'video/mp4' || mimeType === 'video/quicktime';
}

/**
 * One box, or null when what stands there is not one. `end` never leaves its
 * parent. A name nobody can read is still a box while its size leads somewhere.
 */
function boxAt(header: Buffer, offset: number, at: number, limit: number): Box | null {
  if (offset + 8 > header.length || at + 8 > limit) return null;
  const type = header.toString('latin1', offset + 4, offset + 8);
  let size = header.readUInt32BE(offset);
  const open = size === 0;
  let head = 8;
  if (size === 1) {
    if (offset + 16 > header.length) return null;
    size = Number(header.readBigUInt64BE(offset + 8));
    head = 16;
  } else if (open) size = limit - at;
  if (size < head) return null;
  const over = open || at + size > limit;
  if (over && !/^[\x20-\x7e\xa9]{4}$/.test(type)) return null;
  return { type, at, body: Math.min(at + head, limit), end: Math.min(at + size, limit), over };
}

/** Empties a box and calls it unused, which every player skips. */
export const blank = (box: Pick<Box, 'at' | 'body' | 'end'>): Patch[] => [
  { from: box.at + 4, to: box.at + 8, bytes: Buffer.from('free') },
  { from: box.body, to: box.end },
];

/** What a box that plays no part is, by its name and how it begins. */
export function kindOf(type: string, body: Buffer): 'note' | 'harmless' | 'unknown' {
  if (type === 'udta' || type === 'free' || type === 'skip') return 'note';
  // The same box can hold a still picture.
  if (type === 'meta') return [16, 20].some((at) => body.toString('latin1', at, at + 4) === 'pict') ? 'unknown' : 'note';
  if (type !== 'uuid') return 'unknown';
  const id = body.toString('hex', 0, 16);
  return NOTE_IDS.has(id) ? 'note' : HARMLESS_IDS.has(id) ? 'harmless' : 'unknown';
}

/** What to write over in a film, read a part at a time. */
export async function privatePartsOfVideo(read: ReadPart, size: number): Promise<FilmNotes> {
  const looking = look(size, true);
  let next = looking.next();
  while (!next.done) next = looking.next(await read(...next.value));
  return next.value;
}

/** The same for a film in memory, behind a photograph. `end` is where it stops being one; what follows is not looked at. */
export function notesInFilm(film: Buffer): FilmNotes & { readonly end: number } {
  const looking = look(film.length, false);
  let next = looking.next();
  while (!next.done) next = looking.next(film.subarray(next.value[0], next.value[0] + next.value[1]));
  return next.value;
}

function* look(
  size: number,
  toTheEnd: boolean,
): Generator<readonly [from: number, length: number], FilmNotes & { readonly end: number }, Buffer> {
  const patches: Patch[] = [];
  const media: Range[] = [];
  const indexes: { readonly bytes: Buffer; readonly at: number }[] = [];
  let checked = true;
  let pieces = false;
  let at = 0;
  for (let count = 0; size - at >= 8; count += 1) {
    const box: Box | null = count < BOXES_MAX ? boxAt(yield [at, 16], 0, at, size) : null;
    if (!box) break;
    if (box.type === 'mdat') media.push({ from: box.body, to: box.end });
    else if (box.type === 'moov') {
      const bytes: Buffer | null = box.end - box.at > INDEX_MAX ? null : yield [box.at, box.end - box.at];
      if (bytes) indexes.push({ bytes, at: box.at });
      else checked = false;
    } else if (box.type === 'moof') pieces = true;
    else if (!TOP.has(box.type)) {
      const kind = kindOf(box.type, yield [box.body, 32]);
      if (kind === 'note' && !box.over) patches.push(...blank(box));
      else if (kind !== 'harmless') checked = false;
    }
    at = box.end;
  }
  const end = at;
  // Zeros after the last part say nothing.
  for (; toTheEnd && at < size && size - end >= 8; at += PIECE) {
    if (onlyZeros(yield [at, Math.min(PIECE, size - at)])) continue;
    checked = false;
    break;
  }
  if (indexes.length === 0) checked = false;

  const played: Range[] = [];
  const measured: Range[] = [];
  for (const { bytes, at: base } of indexes) {
    const notes = notesInMovie(bytes, base);
    for (const patch of notes.patches) patches.push(patch);
    if (!notes.checked) checked = false;
    for (const track of tracksOf(bytes)) {
      if (track.measures) {
        // In a film sent in pieces the places are in the pieces.
        if (pieces || !track.places) checked = false;
        for (const { from, to } of track.places ?? []) {
          // Only ever inside the film's own data, whatever the index claims.
          for (const data of media) {
            const part = { from: Math.max(from, data.from), to: Math.min(to, data.to) };
            if (part.from < part.to) measured.push(part);
          }
          if (measured.length > RANGES_MAX) break;
        }
      } else played.push(...track.described.map(({ from, to }) => ({ from: from + base, to: to + base })));
    }
  }
  if (measured.length === 0) played.push(...media);
  else {
    for (const { bytes } of indexes) {
      for (const track of tracksOf(bytes)) {
        if (track.measures) continue;
        // Without its places nobody can say what must not be touched.
        for (const place of track.places ?? [{ from: 0, to: size }]) if (played.push(place) > RANGES_MAX) break;
      }
    }
    if (played.length > RANGES_MAX || measured.length > RANGES_MAX || cross(measured, played)) checked = false;
    else for (const part of measured) patches.push(part);
  }
  if (cross(patches, played)) return { patches: [], played, checked: false, end };
  return { patches: inOrder(patches), played: inOrder(played), checked, end };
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
export function notesInMovie(index: Buffer, base: number): Pick<FilmNotes, 'patches' | 'checked'> {
  const patches: Patch[] = [];
  const root = boxAt(index, 0, 0, index.length);
  if (!root) return { patches, checked: false };
  let checked = true;
  /** What is left behind the last box that could be read. */
  const leave = (from: number, to: number) => {
    if (to - from >= 8 && !onlyZeros(index.subarray(from, to))) checked = false;
  };
  const drop = (box: Box) => {
    if (box.type === 'udta') {
      const { boxes, rest } = childrenOf(index, box.body, box.end);
      if (boxes.some(({ type }) => USER_DATA_KEPT.has(type))) {
        for (const note of boxes) {
          if (note.over) checked = false;
          else if (!USER_DATA_KEPT.has(note.type)) patches.push(...blank(note));
        }
        leave(rest, box.end);
        return;
      }
    }
    patches.push(...blank(box));
  };
  const visit = (parent: Box, known: ReadonlySet<string>, into: (box: Box) => void = () => undefined) => {
    const { boxes, rest } = childrenOf(index, parent.body, parent.end);
    for (const box of boxes) {
      if (box.over) checked = false;
      if (known.has(box.type)) into(box);
      else if (!box.over) {
        const kind = kindOf(box.type, index.subarray(box.body, box.end));
        if (kind === 'note') drop(box);
        else if (kind === 'unknown') checked = false;
      }
    }
    leave(rest, parent.end);
  };
  visit(root, IN_MOVIE, (box) => {
    if (box.type !== 'trak') return;
    const handler = handlerOf(index, box);
    if (MEASUREMENTS.has(handler)) {
      if (!box.over) drop(box);
      return;
    }
    // A track nobody here knows, or one so damaged that it does not say what it is.
    if (!PLAYED.has(handler)) {
      checked = false;
      return;
    }
    visit(box, IN_TRACK, (part) => {
      if (part.type === 'mdia') visit(part, IN_MEDIA, (deeper) => {
        if (deeper.type === 'minf') visit(deeper, IN_PARTS);
      });
    });
  });
  return { patches: patches.map((patch) => ({ ...patch, from: patch.from + base, to: patch.to + base })), checked };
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

interface Track {
  readonly measures: boolean;
  /** What says how its data is to be shown, by its place in the index. */
  readonly described: readonly Range[];
  /** Where its data lies in the file, one stretch per chunk; null when it does not say. */
  readonly places: Iterable<Range> | null;
}

function* tracksOf(index: Buffer): Generator<Track> {
  const root = boxAt(index, 0, 0, index.length);
  if (!root) return;
  for (const track of childrenOf(index, root.body, root.end).boxes) {
    if (track.type !== 'trak') continue;
    const table = find(index, track, 'mdia', 'minf', 'stbl');
    const part = (type: string): Buffer | null => {
      const box = table && find(index, table, type);
      return box && box.end - box.body >= 8 ? index.subarray(box.body, box.end) : null;
    };
    const wide = part('co64');
    const chunks = wide ?? part('stco');
    const sizes = part('stsz');
    const runs = part('stsc');
    yield {
      measures: MEASUREMENTS.has(handlerOf(index, track)),
      described: [find(index, track, 'tkhd'), find(index, track, 'mdia', 'mdhd'), find(index, track, 'mdia', 'hdlr'), table]
        .flatMap((box) => (box ? [{ from: box.at, to: box.end }] : [])),
      places: chunks && sizes && runs && sizes.length >= 12 ? placesIn(chunks, wide !== null, sizes, runs) : null,
    };
  }
}

function* placesIn(places: Buffer, wide: boolean, sizes: Buffer, runs: Buffer): Generator<Range> {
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
