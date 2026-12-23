/**
 * Core · archive/write-zip.ts
 * Writing a zip, the other half of `zip.ts`.
 *
 * Deflate, UTF-8 names and nothing else, which is what `readZip` accepts: an
 * archive this writes can always be uploaded back.
 * Layer: core.
 */

import { promisify } from 'node:util';
import { crc32, deflateRaw } from 'node:zlib';

import { ZipError, isSafeArchivePath } from './zip';

export interface ZipInput {
  readonly path: string;
  readonly contents: string | Buffer;
}

const UTF8_NAMES = 0x0800;
const DEFLATE = 8;
/** 1 January 1980, the earliest date the format has. Fixed, so equal files make equal archives. */
const DOS_DATE = 0x0021;

const compress = promisify(deflateRaw);

/** Compressed off the main thread: a large theme takes seconds. */
export async function writeZip(files: readonly ZipInput[]): Promise<Buffer> {
  if (files.length > 0xffff) throw new ZipError('too-many-entries', 'That is more files than one archive can hold.');

  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    if (!isSafeArchivePath(file.path)) throw new ZipError('unsafe-path', `"${file.path}" is not a usable archive path.`);
    const name = Buffer.from(file.path, 'utf8');
    const raw = typeof file.contents === 'string' ? Buffer.from(file.contents, 'utf8') : file.contents;
    const packed = await compress(raw);

    // The fields both headers share, from "version needed" to "extra length".
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(UTF8_NAMES, 2);
    shared.writeUInt16LE(DEFLATE, 4);
    shared.writeUInt16LE(0, 6);
    shared.writeUInt16LE(DOS_DATE, 8);
    shared.writeUInt32LE(crc32(raw), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(raw.length, 18);
    shared.writeUInt16LE(name.length, 22);

    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), shared, name, packed]);

    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    directory.push(
      Buffer.concat([Buffer.from([0x50, 0x4b, 0x01, 0x02, 20, 0]), shared, tail, name]),
    );

    locals.push(local);
    offset += local.length;
  }

  const listing = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(listing.length, 12);
  end.writeUInt32LE(offset, 16);

  return Buffer.concat([...locals, listing, end]);
}
