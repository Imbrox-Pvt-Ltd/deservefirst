/**
 * Core · media/turn.ts
 * Which way up a camera held the picture, and a note that says only that.
 * Layer: core (pure).
 */

/** The smallest note that still says which way is up. */
const TURN_BYTES = 26;
export const EXIF = 'Exif\0\0';

/** The orientation a camera noted, 1 when it noted none, null when the note cannot be read. */
function turnIn(tiff: Buffer): number | null {
  const order = tiff.toString('latin1', 0, 2);
  if (tiff.length < 14 || (order !== 'II' && order !== 'MM')) return null;
  const little = order === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at: number) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const directory = u32(4);
  if (u16(2) !== 42 || directory + 2 > tiff.length) return null;
  const entries = u16(directory);
  for (let index = 0; index < entries; index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) !== 0x0112) continue;
    const turn = u16(entry + 8);
    // Written another way, or as another value: readers may not agree on it.
    return u16(entry + 2) === 3 && u32(entry + 4) === 1 && turn >= 1 && turn <= 8 ? turn : null;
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

/** The short note for this one, `upright` when none is needed, or null when this one cannot be read. */
export function shortNote(note: Buffer): Buffer | 'upright' | null {
  const tiff = note.toString('latin1', 0, 6) === EXIF ? note.subarray(6) : note;
  const turn = turnIn(tiff);
  if (turn === 1) return 'upright';
  return turn === null || tiff.length < TURN_BYTES ? null : turnNote(turn);
}
