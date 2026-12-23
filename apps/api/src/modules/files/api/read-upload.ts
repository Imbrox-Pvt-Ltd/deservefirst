/**
 * Files · api/read-upload.ts
 * A streamed upload, held only while it is small enough to keep.
 *
 * Counted as it arrives. A declared length is a claim, and a body sent in
 * chunks makes none, so the only limit that holds is one applied to the bytes.
 * Layer: api.
 */

import { Readable } from 'node:stream';

import { MAX_FILE_BYTES, tooLarge } from '../domain';

export async function readUpload(
  stream: AsyncIterable<Buffer> | undefined,
  limit: number = MAX_FILE_BYTES,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // Left open on refusal: the transport answers first, then drops the rest.
  const chunksOf = stream instanceof Readable ? stream.iterator({ destroyOnReturn: false }) : (stream ?? []);
  for await (const chunk of chunksOf as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
