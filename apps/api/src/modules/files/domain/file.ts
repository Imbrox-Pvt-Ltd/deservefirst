/**
 * Files · domain/file.ts
 * What a stored file is, and what may become one.
 *
 * Every rule here runs before a byte reaches storage, because the alternative
 * is a half-upload: an object written under a key no row points at, which
 * nothing lists and nothing can delete. The order is deliberate — validate,
 * then write bytes, then write the row, and undo the bytes if the row fails.
 *
 * The allowlist is an allowlist rather than a blocklist. A media library is a
 * place a merchant's staff put things that later get served to shoppers from
 * our origin, so "everything except the dangerous ones" is a list we would be
 * wrong about eventually — an `.html` that runs on our domain and reads a
 * session cookie. Adding a type is one line in `file-type.ts`, beside the check
 * that proves a file is one.
 * Layer: domain.
 */

import { EXTENSION_BY_TYPE } from './file-type';
import { cleanSvg } from './svg';
import type { FocalPoint } from './image-variant';

/** What a file is doing in the library. Archive is NOT delete (§4.7). */
export type FileStatus = 'ready' | 'archived';

/**
 * What a merchant is looking for when they narrow the library.
 *
 * Kinds, not a mime-type list: nobody scanning a media library thinks "show me
 * image/webp". `document` is everything that is neither a picture nor a video.
 */
export type FileKind = 'image' | 'video' | 'document';

/** The orders the library can be read in. A closed set — see the repository. */
export type FileSort = 'newest' | 'oldest' | 'name' | 'name-desc' | 'largest' | 'smallest';

/** One narrowing of the library. Everything absent narrows nothing. */
export interface FileFilter {
  readonly status?: FileStatus;
  readonly search?: string;
  readonly kind?: FileKind;
  readonly minBytes?: number;
  readonly maxBytes?: number;
  /** Whether a description has been written. */
  readonly alt?: 'present' | 'missing';
  readonly sort?: FileSort;
}

export interface StoredFile {
  readonly id: string;
  /** What the merchant called it. Shown everywhere; never used as a key. */
  readonly name: string;
  /** Description for screen readers and for search; empty until someone writes it. */
  readonly alt: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  /** Where the bytes live, relative to the store's own prefix. */
  readonly storageKey: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly status: FileStatus;
  readonly createdAt: string;
  /** Counts edits, so a stale save can be told from a current one. */
  readonly version: number;
  /** Names the current bytes; null for a file stored before versions were kept. */
  readonly contentVersion: string | null;
  /** False while the stored bytes are still to be cleaned of who took them, and where. */
  readonly clean: boolean;
  /** True when part of the file could not be read, so that a position may still be in it. */
  readonly unchecked: boolean;
  /** What a crop must keep in view, or null for the middle. */
  readonly focalPoint: FocalPoint | null;
  /** The folder it lies in, or null at the top of the library. */
  readonly folderId: string | null;
}

/** The types a merchant may upload: exactly those the library can recognise. */
export const ALLOWED_MIME_TYPES: readonly string[] = Object.keys(EXTENSION_BY_TYPE);

/** 20 MB, for everything that has to be held in memory to be checked. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** 1 GB. Video is written to disk as it arrives, so its size costs no memory. */
export const DEFAULT_MAX_VIDEO_BYTES = 1024 * 1024 * 1024;

export interface UploadLimits {
  readonly maxBytes: number;
  readonly maxVideoBytes: number;
}

export const isVideo = (mimeType: string | null): boolean => mimeType?.startsWith('video/') ?? false;

/** 25 megapixels, and nothing longer than a hundred times its own width. */
export const MAX_IMAGE_PIXELS = 25_000_000;
const MAX_IMAGE_RATIO = 100;

/** No room on the disk, or none left of what this program may use. */
const DISK_FULL = new Set(['ENOSPC', 'EDQUOT']);

export const serverFull = (): FileRuleError =>
  new FileRuleError('The server has no room for new files. Nothing is wrong with this one.', 'files.error.serverFull');

export const isServerFull = (error: unknown): boolean =>
  error instanceof FileRuleError && error.reason === 'files.error.serverFull';

/**
 * A full disk in words for whoever uploads, and a line in the log for whoever
 * runs the server: nobody else can do anything about it.
 */
export function sayIfFull(error: unknown, where: string): unknown {
  if (!DISK_FULL.has(String((error as { code?: unknown } | null)?.code))) return error;
  console.error(`[files] NO ROOM ON THE DISK (${where}). Uploads are refused until there is.`);
  return serverFull();
}

export class FileRuleError extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  /**
   * `reason` is the catalogue key the screen shows in the reader's language;
   * the English sentence is for a log and for a client that has no catalogue.
   */
  constructor(
    message: string,
    readonly reason: string,
    readonly params: Readonly<Record<string, string | number>> = {},
  ) {
    super(message);
    this.name = 'FileRuleError';
  }
}

/**
 * A filename safe to put in a URL, keeping enough of the original to be
 * recognisable in a list of forty.
 *
 * The extension is kept separately so a name that is all punctuation still
 * ends up with one — `????.png` becoming `file` would strip the only part a
 * browser uses to decide what it is looking at.
 */
export function safeFileName(name: string): string {
  const trimmed = name.trim().replace(/^.*[\\/]/, '');
  const dot = trimmed.lastIndexOf('.');
  const stem = dot > 0 ? trimmed.slice(0, dot) : trimmed;
  const extension = dot > 0 ? trimmed.slice(dot + 1) : '';

  const slug = stem
    .toLowerCase()
    .normalize('NFKD')
    // The accent, not the letter: "été" is `ete`, never `e-te`.
    .replace(/\p{M}+/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  const suffix = extension.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  const base = slug === '' ? 'file' : slug;
  return suffix === '' ? base : `${base}.${suffix}`;
}

/**
 * Where a file's bytes live inside its store.
 *
 * The id leads, so two files a merchant genuinely named the same thing do not
 * collide and neither has to be renamed behind their back. It also makes the
 * key unguessable, which matters because these are served without a session —
 * a media library's whole point is a URL you can paste into a page.
 *
 * Settled once, at upload. A later rename changes the name and not this, so an
 * address already in a post, a theme or somebody else's site goes on working.
 *
 * The extension comes from the detected type, because the serving route reads
 * the type back from it without asking the database.
 */
export function storageKeyFor(id: string, name: string, mimeType?: string): string {
  const safe = safeFileName(name);
  const extension = mimeType ? EXTENSION_BY_TYPE[mimeType] : undefined;
  if (!extension) return `files/${id}-${safe}`;
  const dot = safe.lastIndexOf('.');
  return `files/${id}-${dot > 0 ? safe.slice(0, dot) : safe}.${extension}`;
}

const FILE_ID = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
// pattern-from: FILE_ID, above.
const ID_IN_KEY = new RegExp(`^files/(${FILE_ID})-`);

/** The file an address names, whatever name follows the id. */
export function fileIdOfKey(key: string): string | null {
  return ID_IN_KEY.exec(key)?.[1] ?? null;
}

/** Every one of this store's files a piece of text links to. */
export function fileIdsLinkedIn(text: string, storeId: string): readonly string[] {
  // pattern-from: FILE_ID, above.
  const links = text.matchAll(new RegExp(`/files/([A-Za-z0-9_-]+)/files/(${FILE_ID})-`, 'g'));
  return [...new Set([...links].filter((link) => link[1] === storeId).map((link) => link[2]!))];
}

/** Every id in a value that may name a file by its id alone. */
export function idsIn(text: string): readonly string[] {
  // pattern-from: FILE_ID, above.
  return [...new Set(text.match(new RegExp(FILE_ID, 'g')) ?? [])];
}

export interface UploadIntent {
  readonly name: string;
  /** What the bytes turned out to be; null when they are nothing we take. */
  readonly mimeType: string | null;
  readonly bytes: number;
  /** The most this one may be; the ordinary limit when absent. */
  readonly limitBytes?: number;
  /** A phone photo in a format most browsers cannot draw. */
  readonly unreadablePhoto?: boolean;
}

export function tooLarge(limitBytes: number = MAX_FILE_BYTES): FileRuleError {
  const megabytes = Math.floor(limitBytes / (1024 * 1024));
  return new FileRuleError(`Files must be ${megabytes} MB or smaller.`, 'files.error.tooLarge', { megabytes });
}

/**
 * Refuses an upload the library should not accept, with the reason a person
 * needs to fix it rather than "invalid request".
 */
export function assertUploadAllowed(intent: UploadIntent): void {
  if (intent.name.trim() === '') {
    throw new FileRuleError('A file needs a name.', 'files.error.name');
  }
  if (intent.bytes <= 0) {
    throw new FileRuleError('That file is empty.', 'files.error.empty');
  }
  const limit = intent.limitBytes ?? MAX_FILE_BYTES;
  if (intent.bytes > limit) throw tooLarge(limit);
  if (intent.unreadablePhoto) {
    throw new FileRuleError(
      'HEIC photos cannot be used on a website. Save the photo as a JPEG, then upload that.',
      'files.error.heic',
    );
  }
  if (intent.mimeType === null || !ALLOWED_MIME_TYPES.includes(intent.mimeType)) {
    throw new FileRuleError(
      'That kind of file cannot be uploaded. ' +
        'Images, PDFs, plain text, CSV, MP4, MOV, WebM and MP3 are accepted.',
      'files.error.type',
    );
  }
}

/** Refuses a picture too big to resize, before anything tries to. */
export function assertImageAllowed(size: { width: number; height: number } | null): void {
  if (!size) return;
  if (size.width * size.height > MAX_IMAGE_PIXELS) {
    const megapixels = MAX_IMAGE_PIXELS / 1_000_000;
    throw new FileRuleError(
      `Images must be ${megapixels} megapixels or smaller.`, 'files.error.pixels', { megapixels },
    );
  }
  const [short, long] = [size.width, size.height].sort((a, b) => a - b) as [number, number];
  if (short === 0 || long / short > MAX_IMAGE_RATIO) {
    throw new FileRuleError('That image is too long and thin to use.', 'files.error.ratio');
  }
}

/**
 * Pixel dimensions, read from the file's own header.
 *
 * Worth the ~40 lines: without it the grid cannot reserve the right space
 * before an image loads, and "is this the 200px logo or the 4000px original"
 * is the question a merchant opens the file to answer. Returns null for
 * anything not recognised rather than guessing — a wrong size is worse than
 * none, because nothing on screen says it was a guess.
 */
export function imageSizeOf(mimeType: string, body: Buffer): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png' && body.length > 24) {
      // IHDR is the first chunk and its width/height are big-endian at 16.
      if (body.toString('ascii', 12, 16) !== 'IHDR') return null;
      return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
    }

    if (mimeType === 'image/gif' && body.length > 10) {
      return { width: body.readUInt16LE(6), height: body.readUInt16LE(8) };
    }

    if (mimeType === 'image/jpeg') {
      // Walk the segment chain to the frame header; the dimensions are not at
      // a fixed offset because any number of metadata segments may precede it.
      let offset = 2;
      let sideways = false;
      while (offset + 9 < body.length) {
        if (body[offset] !== 0xff) return null;
        const marker = body[offset + 1]!;
        const length = body.readUInt16BE(offset + 2);
        // SOF0..SOF15, excluding the four that are not frame headers.
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          const stored = { height: body.readUInt16BE(offset + 5), width: body.readUInt16BE(offset + 7) };
          return sideways ? { width: stored.height, height: stored.width } : stored;
        }
        if (marker === 0xe1) sideways = isSideways(body.subarray(offset + 4, offset + 2 + length));
        offset += 2 + length;
      }
      return null;
    }

    if (mimeType === 'image/webp' && body.length > 30) {
      if (body.toString('ascii', 8, 12) !== 'WEBP') return null;
      const format = body.toString('ascii', 12, 16);
      if (format === 'VP8X') {
        // 24-bit little-endian, stored as one less than the real dimension.
        return {
          width: (body.readUIntLE(24, 3) & 0xffffff) + 1,
          height: (body.readUIntLE(27, 3) & 0xffffff) + 1,
        };
      }
      if (format === 'VP8L') {
        const bits = body.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
      if (format === 'VP8 ') {
        return { width: body.readUInt16LE(26) & 0x3fff, height: body.readUInt16LE(28) & 0x3fff };
      }
      return null;
    }

    if (mimeType === 'image/avif') {
      // Every item states its extent; a thumbnail's is the smaller one.
      let largest: { width: number; height: number } | null = null;
      const header = body.subarray(0, 64 * 1024);
      for (let at = header.indexOf('ispe'); at !== -1; at = header.indexOf('ispe', at + 4)) {
        const found = { width: header.readUInt32BE(at + 8), height: header.readUInt32BE(at + 12) };
        if (!largest || found.width * found.height > largest.width * largest.height) largest = found;
      }
      return largest;
    }

    if (mimeType === 'image/svg+xml') {
      const clean = cleanSvg(body.toString('utf8'));
      return clean?.width && clean.height ? { width: clean.width, height: clean.height } : null;
    }
  } catch {
    // A truncated or lying header is not a reason to refuse the upload; it is
    // a reason not to claim a size.
    return null;
  }

  return null;
}

/**
 * Whether a camera held on its side recorded this photograph.
 *
 * A phone stores a portrait as a landscape plus a note to turn it, and every
 * browser obeys the note. Reporting the stored numbers would reserve a wide
 * space for a tall picture.
 */
function isSideways(exif: Buffer): boolean {
  if (exif.toString('latin1', 0, 6) !== 'Exif\0\0') return false;
  const tiff = exif.subarray(6);
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const directory = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return false;
  for (let index = 0; index < u16(directory); index += 1) {
    const entry = directory + 2 + index * 12;
    if (entry + 10 > tiff.length) return false;
    if (u16(entry) === 0x0112) return u16(entry + 8) >= 5;
  }
  return false;
}

/** Whether this is something the admin can show a thumbnail of. */
export function isImage(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

/**
 * The content type a stored key should be served as.
 *
 * Derived from the extension rather than read from the row, because the route
 * that serves bytes deliberately does not touch the database — it is the path a
 * CDN caches, and a database read per image defeats that.
 *
 * The default is `application/octet-stream`, which browsers download rather
 * than render. That is the safe direction to be wrong in: an unknown type
 * served as something executable is how an upload becomes script running on our
 * origin, and a file that downloads when it should have displayed is merely
 * annoying.
 */
const CONTENT_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
};

export function contentTypeOf(key: string): string {
  const extension = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  return CONTENT_TYPE_BY_EXTENSION[extension] ?? 'application/octet-stream';
}
