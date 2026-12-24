/**
 * Core · media/jpeg-notes.ts
 * The notes in a JPEG, and in the pictures and films that phones put behind it.
 *
 * Behind the end of a photograph a phone keeps a brighter version for screens
 * that can show it, or the seconds before the shutter closed. They belong to
 * the picture, and stay. They carry notes of their own, which go. A large copy
 * for previews goes as well, where the picture itself says it is one: it can
 * show what was cropped away.
 * Layer: core (pure).
 */

import { onlyZeros, type Patch, type Range } from './patches';
import { EXIF, shortNote } from './turn';
import { notesInFilm } from './video-privacy';
import { shownBy } from './xmp';
import { Unreadable } from './unreadable';

/** A section to take out, or to have others in its place. */
export interface Note extends Range {
  readonly instead: Buffer | null;
}

export interface JpegNotes {
  readonly notes: readonly Note[];
  /** Where the picture ends. */
  readonly end: number;
  /** What stands behind it, when anything there stays. */
  readonly tail: { readonly patches: readonly Patch[]; readonly end: number } | null;
  readonly checked: boolean;
}

/** A real picture has a few dozen sections; a file made to waste time has millions. */
const SECTIONS_MAX = 20_000;
/** Pictures, films and stretches of anything else behind one picture. */
const BEHIND_MAX = 1_000;
const XMP = 'http://ns.adobe.com/xap/1.0/\0';
const PLACES = 'MPF\0';

/** Sections by how they begin, for each marker that applications share. */
const KNOWN: Readonly<Record<number, Readonly<Record<string, 'note' | 'stays'>>>> = {
  0xe0: { 'JFXX\0': 'note' },
  0xe1: { 'http://ns.adobe.com/xmp/extension/\0': 'note' },
  0xe2: { 'ICC_PROFILE\0': 'stays', 'urn:iso:std:iso:ts:21496:-1\0': 'stays' },
  0xe3: { 'Meta\0': 'note', 'META\0': 'note' },
  0xe5: { 'RMETA\0': 'note' },
  0xe6: { 'GoPro\0': 'note' },
  0xea: { 'UNICODE\0': 'note' },
  0xec: { Ducky: 'stays', PictureInfo: 'note', '[picture info]': 'note' },
  0xed: { 'Photoshop 3.0\0': 'note' },
  0xee: { Adobe: 'stays' },
};

export function jpegNotes(body: Buffer): JpegNotes {
  const main = sections(body, 0);
  const behind = main.ended ? tailOf(body, main) : { patches: [], end: main.end, checked: true };
  const tail = behind.end > main.end ? behind : null;
  const notes = tail || !main.places ? main.notes : [...main.notes, { ...main.places, instead: null }];
  return {
    notes: [...notes].sort((a, b) => a.from - b.from), end: main.end, tail, checked: main.checked && behind.checked,
  };
}

interface Sections {
  readonly notes: readonly Note[];
  /** The section that says where other pictures lie behind this one. */
  readonly places: Range | null;
  readonly end: number;
  readonly ended: boolean;
  readonly checked: boolean;
}

/** One picture, from its first bytes to its end or the end of the file. */
function sections(body: Buffer, start: number): Sections {
  const notes: Note[] = [];
  let places: Range | null = null;
  let checked = true;
  let turned = false;
  let count = 0;
  let at = start + 2;
  while (at + 1 < body.length) {
    if (body[at] !== 0xff || body[at + 1] === 0xff) {
      if (body[at] !== 0xff && body[at] !== 0) checked = false;
      at += 1;
      continue;
    }
    const marker = body[at + 1]!;
    if (marker === 0xd9) return { notes, places, end: at + 2, ended: true, checked };
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const end = at + 4 > body.length ? Infinity : at + 2 + body.readUInt16BE(at + 2);
    if (end > body.length) {
      // Cut short. What is left of it stays.
      if (marker >= 0xe0) checked = false;
      break;
    }
    if (end < at + 4) {
      checked = false;
      at += 2;
      continue;
    }
    if ((count += 1) > SECTIONS_MAX) throw new Unreadable('Too many parts.');
    if (marker === 0xda) {
      at = pastScan(body, end);
      continue;
    }
    if (marker >= 0xe0 && !markerAt(body, end)) {
      // Its length is wrong, so nobody knows what of this is the note.
      if (!onlyZeros(body.subarray(at + 4, end))) checked = false;
    } else if (marker >= 0xe0) {
      const section = body.subarray(at, end);
      const says = (words: string) => section.toString('latin1', 4, 4 + words.length) === words;
      if (marker === 0xe2 && says(PLACES) && !places) places = { from: at, to: end };
      else if (marker === 0xe1 && says(EXIF)) {
        const note = turned ? 'upright' : shortNote(section.subarray(4));
        if (note === null) checked = checked && onlyZeros(section.subarray(4 + EXIF.length));
        else {
          const instead = note === 'upright' ? null : sectionOf(0xe1, Buffer.from(EXIF, 'latin1'), note);
          if (instead) turned = true;
          // In a file where nothing moves, zeros follow the short one.
          const already = instead !== null && section.length >= instead.length &&
            section.subarray(4, instead.length).equals(instead.subarray(4)) && onlyZeros(section.subarray(instead.length));
          if (!already) {
            notes.push({ from: at, to: end, instead });
          }
        }
      } else if (marker === 0xe1 && says(XMP)) {
        const shown = shownBy(section.subarray(4 + XMP.length));
        if (shown === null) checked = false;
        else if (shown === 'none') notes.push({ from: at, to: end, instead: null });
        else if (!shown.equals(section.subarray(4 + XMP.length))) {
          notes.push({ from: at, to: end, instead: sectionOf(0xe1, Buffer.from(XMP, 'latin1'), shown) });
        }
      } else if (marker === 0xe0 && says('JFIF\0')) {
        // Its small copy of the picture goes; the shape of its dots stays.
        if (section.length > 18 && !onlyZeros(section.subarray(16))) {
          const plain = Buffer.from(section.subarray(0, 18));
          plain.writeUInt16BE(16, 2);
          plain[16] = 0;
          plain[17] = 0;
          notes.push({ from: at, to: end, instead: plain });
        }
      } else {
        const known = marker === 0xfe ? 'note'
          : marker === 0xeb && section.includes('c2pa') ? 'note'
            : Object.entries(KNOWN[marker] ?? {}).find(([words]) => says(words))?.[1];
        // Empty since an earlier cleaning, or empty anyway.
        const empty = onlyZeros(section.subarray(4));
        if (known === 'note' && !empty) notes.push({ from: at, to: end, instead: null });
        else if (known !== 'stays' && !empty) checked = false;
      }
    }
    at = end;
  }
  return { notes, places, end: body.length, ended: false, checked };
}

/** Whether a part of the picture begins here. */
function markerAt(body: Buffer, at: number): boolean {
  const next = body[at + 1] ?? 0;
  return body[at] === 0xff && next >= 0xc0 && (next < 0xd0 || next > 0xd8);
}

function sectionOf(marker: number, ...parts: readonly Buffer[]): Buffer {
  const whole = Buffer.concat([Buffer.from([0xff, marker, 0, 0]), ...parts]);
  whole.writeUInt16BE(whole.length - 2, 2);
  return whole;
}

/** The next marker behind the picture's data that is not part of it. */
function pastScan(body: Buffer, from: number): number {
  for (let at = body.indexOf(0xff, from); at >= 0 && at + 1 < body.length; at = body.indexOf(0xff, at)) {
    const next = body[at + 1]!;
    if (next === 0 || (next >= 0xd0 && next <= 0xd7)) at += 2;
    else if (next === 0xff) at += 1;
    else return at;
  }
  return body.length;
}

/** A section as long as it was, with zeros after what may be said. */
export function inPlace({ from, to, instead }: Note): Patch[] {
  const says = instead?.subarray(4) ?? Buffer.alloc(0);
  return [{ from: from + 4, to: from + 4 + says.length, bytes: says }, { from: from + 4 + says.length, to }];
}

// --- behind the picture -----------------------------------------------------------

function tailOf(body: Buffer, main: Sections): { patches: readonly Patch[]; end: number; checked: boolean } {
  const patches: Patch[] = [];
  const previews = main.places ? previewsNamedIn(body, main.places) : new Set<number>();
  let checked = true;
  let stays = main.end;
  let film = main.end;
  let picture = main.end;
  let count = 0;
  for (let at = main.end; at < body.length; ) {
    if ((count += 1) > BEHIND_MAX || patches.length > SECTIONS_MAX) throw new Unreadable('Too many parts.');
    while (at < body.length && body[at] === 0) at += 1;
    if (at >= body.length) break;
    if (body[at] === 0xff && body[at + 1] === 0xd8 && body[at + 2] === 0xff) {
      const other = sections(body, at);
      if (other.ended && previews.has(at)) patches.push({ from: at, to: other.end });
      else {
        patches.push(...other.notes.flatMap(inPlace));
        if (!other.checked || !other.ended) checked = false;
        stays = Math.max(stays, other.end);
      }
      at = other.end;
      continue;
    }
    // The name of a film stands behind its length, whose first byte is zero.
    const named = body.toString('latin1', at, at + 8).indexOf('ftyp');
    const from = at + named - 4;
    if (named >= 1 && named <= 4 && from >= main.end) {
      const found = notesInFilm(body.subarray(from));
      for (const patch of found.patches) patches.push({ ...patch, from: patch.from + from, to: patch.to + from });
      if (!found.checked) checked = false;
      if (found.end > 8) {
        at = from + found.end;
        stays = Math.max(stays, at);
        continue;
      }
    }
    checked = false;
    stays = body.length;
    // Looked for again only when passed, so that a long file is read once.
    if (film <= at + 4) film = placeOf(body, 'ftyp', 'latin1', at + 5);
    if (picture <= at) picture = placeOf(body, 'ffd8ff', 'hex', at + 1);
    const next = Math.min(film - 4, picture);
    if (next >= body.length) break;
    at = next;
  }
  return { patches, end: stays, checked };
}

function placeOf(body: Buffer, words: string, encoding: 'latin1' | 'hex', from: number): number {
  const at = body.indexOf(words, from, encoding);
  return at < 0 ? Infinity : at;
}

/** Where the pictures begin that this section calls large copies for a preview. */
function previewsNamedIn(body: Buffer, places: Range): ReadonlySet<number> {
  const found = new Set<number>();
  const base = places.from + 8;
  const tiff = body.subarray(base, places.to);
  if (tiff.length < 14) return found;
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at: number) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const directory = u32(4);
  if (directory + 2 > tiff.length) return found;
  for (let index = 0; index < u16(directory); index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) break;
    if (u16(entry) !== 0xb002) continue;
    const list = u32(entry + 8);
    for (let at = list; at + 16 <= Math.min(tiff.length, list + u32(entry + 4)); at += 16) {
      if (((u32(at) >> 16) & 0xff) === 1) found.add(base + u32(at + 8));
    }
  }
  return found;
}
