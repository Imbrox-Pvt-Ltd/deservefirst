/**
 * Core · media/patches.ts
 * Parts of a file written over without moving anything else in it.
 *
 * A video's index and an AVIF name places in the file by their distance from
 * its start, so nothing may be cut out of them. What must go is written over
 * instead, and every range request keeps meaning what it meant.
 * Layer: core (pure).
 */

export interface Patch {
  readonly from: number;
  readonly to: number;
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

/** Writes the patches into a piece that starts `at` bytes into the file. */
export function overwrite(piece: Buffer, at: number, patches: readonly Patch[]): void {
  const end = at + piece.byteLength;
  // The first that reaches into this piece: there may be a great many of them.
  let low = 0;
  let high = patches.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (patches[middle]!.to <= at) low = middle + 1;
    else high = middle;
  }
  for (let index = low; index < patches.length && patches[index]!.from < end; index += 1) {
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
