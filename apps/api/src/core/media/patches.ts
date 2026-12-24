/**
 * Core · media/patches.ts
 * Parts of a file written over without moving anything else in it.
 *
 * A video's index and an AVIF name places in the file by their distance from
 * its start, so nothing may be cut out of them. What must go is written over
 * instead, and every range request keeps meaning what it meant.
 * Layer: core (pure).
 */

export interface Range {
  readonly from: number;
  readonly to: number;
}

export interface Patch extends Range {
  /** What stands there instead; zeros when absent. */
  readonly bytes?: Buffer;
}

/** In order and without overlaps, which is what applying them once needs. */
export function inOrder(patches: readonly Patch[]): readonly Patch[] {
  const sorted = patches.filter((patch) => patch.to > patch.from).sort((a, b) => a.from - b.from || b.to - a.to);
  const out: Patch[] = [];
  for (const patch of sorted) {
    const last = out.at(-1);
    if (!last || patch.from >= last.to) out.push(patch);
    else if (patch.to > last.to) out.push({ from: last.to, to: patch.to });
  }
  return out;
}

/** Whether anything of one list lies in anything of the other. */
export function cross(one: readonly Range[], other: readonly Range[]): boolean {
  const [a, b] = [one, other].map((ranges) => ranges.filter(({ from, to }) => to > from).sort((x, y) => x.from - y.from)) as [Range[], Range[]];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i]!.to <= b[j]!.from) i += 1;
    else if (b[j]!.to <= a[i]!.from) j += 1;
    else return true;
  }
  return false;
}

const ZEROS = Buffer.alloc(64 * 1024);

export function onlyZeros(piece: Buffer): boolean {
  for (let at = 0; at < piece.length; at += ZEROS.length) {
    const end = Math.min(at + ZEROS.length, piece.length);
    if (piece[at] !== 0 || piece.compare(ZEROS, 0, end - at, at, end) !== 0) return false;
  }
  return true;
}

/** The first of these, which are in order, that reaches past `at`. There may be a great many. */
export function firstPast(ranges: readonly Range[], at: number): number {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ranges[middle]!.to <= at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Writes the patches into a piece that starts `at` bytes into the file. */
export function overwrite(piece: Buffer, at: number, patches: readonly Patch[]): void {
  const end = at + piece.byteLength;
  for (let index = firstPast(patches, at); index < patches.length && patches[index]!.from < end; index += 1) {
    const patch = patches[index]!;
    const from = Math.max(patch.from, at);
    const to = Math.min(patch.to, end);
    if (patch.bytes) patch.bytes.copy(piece, from - at, from - patch.from, to - patch.from);
    else piece.fill(0, from - at, to - at);
  }
}

/** A stream of a file's bytes from `at` onwards, with the patches in place. */
export async function* overwritten(
  source: AsyncIterable<Buffer>,
  at: number,
  patches: readonly Patch[],
): AsyncGenerator<Buffer> {
  let position = at;
  for await (const piece of source) {
    overwrite(piece, position, patches);
    position += piece.byteLength;
    yield piece;
  }
}
