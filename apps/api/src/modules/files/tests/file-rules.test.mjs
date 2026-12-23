/**
 * Files · tests/file-rules.test.mjs
 * What may be uploaded, what it is called once it is, and how big it is.
 *
 * These run without a database or a bucket on purpose — every one of them is a
 * rule, and a rule that can only be checked by uploading a file is a rule
 * nobody checks. The header-reading tests carry real bytes rather than
 * fixtures, so the file is self-contained and the assertions can be read
 * against the format spec they came from.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import test from 'node:test';

import {
  MAX_FILE_BYTES,
  assertImageAllowed,
  assertUploadAllowed,
  contentTypeOf,
  imageSizeOf,
  isImage,
  safeFileName,
  storageKeyFor,
} from '../../../../dist/modules/files/domain/index.js';

const ok = { name: 'photo.png', mimeType: 'image/png', bytes: 1024 };

test('an ordinary image is accepted', () => {
  assert.doesNotThrow(() => assertUploadAllowed(ok));
});

test('a type the library cannot recognise is refused', () => {
  for (const mimeType of [null, 'text/html', 'application/javascript', 'application/x-sh']) {
    assert.throws(() => assertUploadAllowed({ ...ok, mimeType }), /cannot be uploaded/, String(mimeType));
  }
});

test('a phone photo browsers cannot draw is refused with what to do about it', () => {
  assert.throws(() => assertUploadAllowed({ ...ok, mimeType: null, unreadablePhoto: true }), /JPEG/);
});

test('a refusal carries the key a French screen translates', () => {
  assert.throws(() => assertUploadAllowed({ ...ok, bytes: MAX_FILE_BYTES + 1 }), (error) => {
    assert.equal(error.reason, 'files.error.tooLarge');
    assert.deepEqual(error.params, { megabytes: 20 });
    return true;
  });
});

test('an image past 25 megapixels, or absurdly thin, is refused', () => {
  assert.doesNotThrow(() => assertImageAllowed({ width: 5000, height: 5000 }));
  assert.throws(() => assertImageAllowed({ width: 5001, height: 5000 }), /25 megapixels/);
  assert.throws(() => assertImageAllowed({ width: 1, height: 101 }), /thin/);
});

test('an empty file is refused rather than stored as a zero-byte object', () => {
  assert.throws(() => assertUploadAllowed({ ...ok, bytes: 0 }), /empty/);
});

test('a file over the cap is refused, in megabytes a person can act on', () => {
  assert.throws(() => assertUploadAllowed({ ...ok, bytes: MAX_FILE_BYTES + 1 }), /20 MB or smaller/);
  assert.doesNotThrow(() => assertUploadAllowed({ ...ok, bytes: MAX_FILE_BYTES }));
});

test('a nameless file is refused', () => {
  assert.throws(() => assertUploadAllowed({ ...ok, name: '   ' }), /needs a name/);
});

test('a filename becomes URL-safe without losing what it was', () => {
  assert.equal(safeFileName('Spring Banner FINAL (2).PNG'), 'spring-banner-final-2.png');
  assert.equal(safeFileName('Été à la plage.png'), 'ete-a-la-plage.png');
  assert.equal(safeFileName('  photo.JPEG '), 'photo.jpeg');
  // A path is never a name: a browser on Windows sends one, and joining it
  // into a key would write outside the directory the key belongs in.
  assert.equal(safeFileName('C:\\Users\\me\\logo.png'), 'logo.png');
  assert.equal(safeFileName('../../etc/passwd'), 'passwd');
});

test('a name that is entirely punctuation still ends up with an extension', () => {
  // `????.png` reducing to `file` would strip the only part a browser uses to
  // decide what it is looking at.
  assert.equal(safeFileName('????.png'), 'file.png');
});

test('the storage key leads with the id, so two files of one name never collide', () => {
  const a = storageKeyFor('11111111-1111-4111-8111-111111111111', 'logo.png');
  const b = storageKeyFor('22222222-2222-4222-8222-222222222222', 'logo.png');
  assert.notEqual(a, b);
  assert.match(a, /^files\/11111111-1111-4111-8111-111111111111-logo\.png$/);
});

test('the stored extension is the detected type, whatever the name claimed', () => {
  assert.match(storageKeyFor('i', 'photo.png', 'image/jpeg'), /photo\.jpg$/);
  assert.match(storageKeyFor('i', 'page.html', 'text/plain'), /page\.txt$/);
});

/** A real PNG: signature, IHDR for the given size, one IDAT, IEND. */
function png(width, height) {
  const chunk = (type, body) => {
    const out = Buffer.alloc(8 + body.length + 4);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'ascii');
    body.copy(out, 8);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(width * height * 4 + height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('PNG dimensions are read from the header', () => {
  assert.deepEqual(imageSizeOf('image/png', png(1200, 630)), { width: 1200, height: 630 });
});

test('GIF dimensions are read from the header', () => {
  const gif = Buffer.alloc(16);
  gif.write('GIF89a', 0, 'ascii');
  gif.writeUInt16LE(640, 6);
  gif.writeUInt16LE(480, 8);
  assert.deepEqual(imageSizeOf('image/gif', gif), { width: 640, height: 480 });
});

test('JPEG dimensions are found past the metadata segments', () => {
  /**
   * The case a fixed offset gets wrong. A real JPEG carries any number of
   * segments before the frame header, so the reader has to walk the chain —
   * this one puts an APP0 in the way exactly as a camera would.
   */
  const app0 = Buffer.concat([
    Buffer.from([0xff, 0xe0]),
    (() => {
      const b = Buffer.alloc(2);
      b.writeUInt16BE(16, 0);
      return b;
    })(),
    Buffer.alloc(14),
  ]);
  const sof0 = Buffer.alloc(11);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(9, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(768, 5);
  sof0.writeUInt16BE(1024, 7);

  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof0]);
  assert.deepEqual(imageSizeOf('image/jpeg', jpeg), { width: 1024, height: 768 });
});

test('a photograph taken sideways reports the size it is seen at', () => {
  // Orientation 6, little-endian, in the smallest EXIF block that can say so.
  const tiff = Buffer.alloc(26);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x0112, 10);
  tiff.writeUInt16LE(3, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt16LE(6, 18);
  const exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif]);
  const sof = Buffer.from([0xff, 0xc0, 0, 9, 8, 0x03, 0x00, 0x04, 0x00, 0, 0]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), app1, sof]);
  assert.deepEqual(imageSizeOf('image/jpeg', jpeg), { width: 768, height: 1024 });
});

test('an unreadable or non-image file claims no size at all', () => {
  // A wrong size is worse than none: nothing on screen says it was a guess.
  assert.equal(imageSizeOf('application/pdf', Buffer.from('%PDF-1.7')), null);
  assert.equal(imageSizeOf('image/png', Buffer.from('not really a png')), null);
  assert.equal(imageSizeOf('image/jpeg', Buffer.alloc(4)), null);
});

test('what gets a thumbnail is decided by the type, not the extension', () => {
  assert.ok(isImage('image/webp'));
  assert.ok(!isImage('application/pdf'));
});

test('an unknown extension is served as a download, never as something runnable', () => {
  /**
   * The safe direction to be wrong in. An unknown type served as HTML is how an
   * upload becomes script running on our origin; a file that downloads when it
   * should have displayed is merely annoying.
   */
  assert.equal(contentTypeOf('files/x-abc.png'), 'image/png');
  assert.equal(contentTypeOf('files/x-abc.pdf'), 'application/pdf');
  assert.equal(contentTypeOf('files/x-abc.weird'), 'application/octet-stream');
  assert.equal(contentTypeOf('files/no-extension'), 'application/octet-stream');
  assert.equal(contentTypeOf('files/x.html'), 'application/octet-stream');
});
