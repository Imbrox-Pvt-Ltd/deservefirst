/**
 * Files · infrastructure/upload-spool.ts
 * Where a large upload waits on disk until it is known to be wanted.
 *
 * Counted, hashed and written a piece at a time, so a gigabyte costs the memory
 * of one piece. The hash is taken on the way past because both the address's
 * version and an object store's signature need it, and a second read of a file
 * this size is a second gigabyte.
 *
 * Stops while the disk still has room for the rest of the platform. Whatever a
 * crash left behind is swept by the next upload.
 * Scope: platform; an upload belongs to no store until it is accepted.
 * Layer: infrastructure.
 */

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';

import { firstPast, overwrite, privatePartsOfVideo, type Range } from '../../../core/media';

import { sayIfFull, serverFull, tooLarge } from '../domain';
import type { SpooledFile, UploadSpool } from '../application/ports';

/** Never filled past this much free space. */
const RESERVE_BYTES = 1024 * 1024 * 1024;
const CHECK_EVERY_BYTES = 64 * 1024 * 1024;
const ABANDONED_MS = 24 * 60 * 60 * 1000;
/** Enough to recognise any type the library takes. */
const HEAD_BYTES = 4096;
const PIECE_BYTES = 1024 * 1024;

export class DiskSpool implements UploadSpool {
  constructor(
    private readonly directory: string,
    private readonly reserveBytes: number = RESERVE_BYTES,
  ) {}

  async receive(source: AsyncIterable<Buffer>, limitBytes: number): Promise<SpooledFile> {
    const refuse = (error: unknown): never => {
      throw sayIfFull(error, 'receiving an upload');
    };
    await mkdir(this.directory, { recursive: true, mode: 0o700 }).catch(refuse);
    await this.sweep();
    const path = join(this.directory, `${randomUUID()}.upload`);
    const discard = () => rm(path, { force: true });
    const file = await open(path, 'wx', 0o600).catch(refuse);
    const hash = createHash('sha256');
    let head = Buffer.alloc(0);
    let size = 0;
    let checkedAt = -CHECK_EVERY_BYTES;
    try {
      for await (const piece of source) {
        size += piece.byteLength;
        if (size > limitBytes) throw tooLarge(limitBytes);
        if (size - checkedAt >= CHECK_EVERY_BYTES) {
          await this.assertRoom();
          checkedAt = size;
        }
        if (head.byteLength < HEAD_BYTES) head = Buffer.concat([head, piece.subarray(0, HEAD_BYTES - head.byteLength)]);
        hash.update(piece);
        // `writeFile` on an open handle continues from where the last one ended,
        // and unlike `write` it does not return with part of the piece unwritten.
        await file.writeFile(piece);
      }
      await file.close();
    } catch (error) {
      await file.close().catch(() => undefined);
      await discard();
      return refuse(error);
    }
    return { path, size, sha256: hash.digest('hex'), head, discard };
  }

  async clean(file: SpooledFile): Promise<SpooledFile & { readonly checked: boolean }> {
    const handle = await open(file.path, 'r+');
    try {
      const read = async (from: number, length: number): Promise<Buffer> => {
        const wanted = Buffer.alloc(Math.max(0, Math.min(length, file.size - from)));
        for (let got = 0; got < wanted.length; ) {
          const { bytesRead } = await handle.read(wanted, got, wanted.length - got, from + got);
          if (bytesRead === 0) return wanted.subarray(0, got);
          got += bytesRead;
        }
        return wanted;
      };
      const { patches, played, checked } = await privatePartsOfVideo(read, file.size);
      if (patches.length === 0) return { ...file, checked };

      // Read again as it is written: its hash is another one now.
      const hash = createHash('sha256');
      let head = file.head;
      for (let at = 0; at < file.size; ) {
        const piece = await read(at, PIECE_BYTES);
        if (piece.length === 0) throw new Error('A waiting upload became shorter.');
        const before = Buffer.from(piece);
        overwrite(piece, at, patches);
        if (!piece.equals(before)) {
          if (!samePlayed(before, piece, at, played)) throw new Error('Cleaning would have changed what a film plays.');
          for (let put = 0; put < piece.length; ) {
            put += (await handle.write(piece, put, piece.length - put, at + put)).bytesWritten;
          }
        }
        if (at === 0) head = Buffer.from(piece.subarray(0, HEAD_BYTES));
        hash.update(piece);
        at += piece.length;
      }
      return { ...file, sha256: hash.digest('hex'), head, checked };
    } finally {
      await handle.close();
    }
  }

  private async assertRoom(): Promise<void> {
    const disk = await statfs(this.directory);
    if (disk.bavail * disk.bsize > this.reserveBytes) return;
    console.error(`[files] LESS THAN ${Math.round(this.reserveBytes / 1048576)} MB FREE for uploads. They are refused until there is more.`);
    throw serverFull();
  }

  private async sweep(): Promise<void> {
    for (const name of await readdir(this.directory)) {
      if (!name.endsWith('.upload')) continue;
      const path = join(this.directory, name);
      const age = Date.now() - ((await stat(path).catch(() => null))?.mtimeMs ?? Date.now());
      if (age > ABANDONED_MS) await rm(path, { force: true });
    }
  }
}

/** Whether two versions of the piece at `at` agree wherever one of these stretches, in order, reaches into it. */
function samePlayed(before: Buffer, after: Buffer, at: number, played: readonly Range[]): boolean {
  for (let index = firstPast(played, at); index < played.length && played[index]!.from < at + before.length; index += 1) {
    const start = Math.max(played[index]!.from - at, 0);
    const end = Math.min(played[index]!.to - at, before.length);
    if (before.compare(after, start, end, start, end) !== 0) return false;
  }
  return true;
}
