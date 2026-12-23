/**
 * Files · application/receive-upload.ts
 * Takes an upload off the wire, in memory or onto disk.
 *
 * The first bytes say what it is. Video goes to disk as it arrives and may be
 * large. Everything else has to be read whole anyway — a picture is measured,
 * an SVG rebuilt — so it is held in memory, under the small limit.
 *
 * Counted as it arrives: a declared length is a claim, and a body sent in
 * chunks makes none. Layer: application.
 */

import { Readable } from 'node:stream';

import { detectType, isVideo, tooLarge, type UploadLimits } from '../domain';
import type { SpooledFile, UploadSpool } from './ports';

/** More than any signature needs, less than any network piece usually is. */
const SNIFF_BYTES = 64;

export async function receiveUpload(
  stream: AsyncIterable<Buffer> | undefined,
  limits: UploadLimits,
  spool: UploadSpool,
): Promise<Buffer | SpooledFile> {
  // Left open on refusal: the transport answers first, then drops the rest.
  const source = (
    stream instanceof Readable ? stream.iterator({ destroyOnReturn: false }) : (stream ?? [])
  ) as AsyncIterable<Buffer>;
  const pieces = (async function* () {
    yield* source;
  })();
  try {
    return await sortOut(pieces, limits, spool);
  } finally {
    // Lets go of the stream. Held, it would never flow again, and whatever is
    // sent on the connection next would be cut off.
    await pieces.return();
  }
}

async function sortOut(
  pieces: AsyncGenerator<Buffer>,
  limits: UploadLimits,
  spool: UploadSpool,
): Promise<Buffer | SpooledFile> {
  const held: Buffer[] = [];
  let size = 0;
  let sniffed = false;
  for (;;) {
    const { done, value } = await pieces.next();
    if (done) return Buffer.concat(held, size);
    held.push(value);
    size += value.byteLength;
    if (!sniffed && size >= SNIFF_BYTES) {
      sniffed = true;
      const head = Buffer.concat(held, size);
      if (isVideo(detectType(head, ''))) {
        const whole = async function* () {
          yield head;
          yield* pieces;
        };
        return spool.receive(whole(), limits.maxVideoBytes);
      }
    }
    if (size > limits.maxBytes) throw tooLarge(limits.maxBytes);
  }
}
