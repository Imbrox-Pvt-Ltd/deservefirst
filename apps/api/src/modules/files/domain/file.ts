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
 * wrong about eventually — an `.svg` carrying script, an `.html` that runs on
 * our domain and reads a session cookie. Adding a type is one line here.
 * Layer: domain.
 */

/** What a file is doing in the library. Archive is NOT delete (§4.7). */
export type FileStatus = 'ready' | 'archived';

/**
 * What a merchant is looking for when they narrow the library.
 *
 * Two kinds, not a mime-type list: nobody scanning a media library thinks
 * "show me image/webp". They think "the pictures" or "the PDFs I attach to
 * orders", and a filter offering twelve mime types is one nobody uses.
 */
export type FileKind = 'image' | 'document';

/** The orders the library can be read in. A closed set — see the repository. */
export type FileSort = 'newest' | 'oldest' | 'name' | 'largest';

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
}

/**
 * The types a merchant may upload.
 *
 * SVG is deliberately absent. It is an image everywhere else in the product and
 * a script host here: served from our origin it can read whatever the origin
 * can. Supporting it safely means sanitising or serving from a separate domain,
 * and neither is something to do quietly as part of an upload button.
 */
export const ALLOWED_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'video/mp4',
  'audio/mpeg',
];

/** 20 MB. The route's own body limit is the other half of this bound. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class FileRuleError extends Error {
  readonly status = 422;
  readonly code = 'validation_failed';
  constructor(message: string) {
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
 */
export function storageKeyFor(id: string, name: string): string {
  return `files/${id}-${safeFileName(name)}`;
}

export interface UploadIntent {
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: number;
}

/**
 * Refuses an upload the library should not accept, with the reason a person
 * needs to fix it rather than "invalid request".
 */
export function assertUploadAllowed(intent: UploadIntent): void {
  if (intent.name.trim() === '') {
    throw new FileRuleError('A file needs a name.');
  }
  if (intent.bytes <= 0) {
    throw new FileRuleError('That file is empty.');
  }
  if (intent.bytes > MAX_FILE_BYTES) {
    const mb = Math.round(MAX_FILE_BYTES / (1024 * 1024));
    throw new FileRuleError(`Files must be ${mb} MB or smaller.`);
  }
  if (!ALLOWED_MIME_TYPES.includes(intent.mimeType)) {
    throw new FileRuleError(
      `${intent.mimeType || 'That kind of file'} cannot be uploaded. ` +
        'Images, PDFs, plain text, CSV, MP4 and MP3 are accepted.',
    );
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
      while (offset + 9 < body.length) {
        if (body[offset] !== 0xff) return null;
        const marker = body[offset + 1]!;
        const length = body.readUInt16BE(offset + 2);
        // SOF0..SOF15, excluding the four that are not frame headers.
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: body.readUInt16BE(offset + 5), width: body.readUInt16BE(offset + 7) };
        }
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
  } catch {
    // A truncated or lying header is not a reason to refuse the upload; it is
    // a reason not to claim a size.
    return null;
  }

  return null;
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
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
};

export function contentTypeOf(key: string): string {
  const extension = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  return CONTENT_TYPE_BY_EXTENSION[extension] ?? 'application/octet-stream';
}
