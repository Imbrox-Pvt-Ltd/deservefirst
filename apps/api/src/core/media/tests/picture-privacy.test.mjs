/**
 * Core · media/tests/picture-privacy.test.mjs
 * What a picture says about its photographer goes; what it looks like stays.
 *
 * Every file is a real one, made and read back by the image library, so that
 * "looks the same" means the same pixels and not the same intentions.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

import { withoutPrivateParts } from '../../../../dist/core/media/index.js';

const web = createRequire(new URL('../../../../../web/package.json', import.meta.url));
const sharp = createRequire(web.resolve('next/package.json'))('sharp');

const SECRETS = ['GPSSECRET', 'SERIAL-4711', 'Olive Owner', 'xmpSecret', 'trailing film'];

const picture = () =>
  sharp({ create: { width: 48, height: 32, channels: 3, background: '#c04020' } })
    .composite([{ input: Buffer.from('<svg width="48" height="32"><circle cx="9" cy="9" r="7" fill="#1040c0"/></svg>') }]);

/** With a position, a serial number, an owner and a way up. */
const noted = (image, orientation = 6) =>
  image
    .withExif({
      IFD0: { Make: 'GPSSECRET', Artist: 'Olive Owner' },
      IFD2: { BodySerialNumber: 'SERIAL-4711' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 30/1', GPSLongitudeRef: 'E', GPSLongitude: '2/1 17/1 40/1' },
    })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><d>xmpSecret</d></x:xmpmeta>')
    .withMetadata({ orientation, icc: 'p3' });

const pixels = async (body, options) => sharp(body, options).rotate().raw().toBuffer({ resolveWithObject: true });
const says = (body) => SECRETS.filter((secret) => body.includes(secret));

async function assertClean(type, body) {
  assert.ok(says(body).length > 0, 'the picture had something to hide');
  const given = Buffer.from(body);
  const clean = withoutPrivateParts(type, body);
  assert.ok(given.equals(body), 'the original is left alone');
  assert.deepEqual(says(clean), []);

  const [before, after] = await Promise.all([pixels(body), pixels(clean)]);
  assert.ok(before.data.equals(after.data), 'the same pixels');
  assert.deepEqual([after.info.width, after.info.height], [before.info.width, before.info.height], 'the same way up');
  const notes = await sharp(clean).metadata();
  assert.ok(notes.icc, 'the colour profile stays');
  assert.equal(notes.xmp?.includes('xmpSecret') ?? false, false);

  assert.equal(withoutPrivateParts(type, clean), clean, 'a clean picture is the same buffer');
  assert.ok(withoutPrivateParts(type, Buffer.from(body), { reuse: true }).equals(clean), 'the same result in the buffer it came in');
  return clean;
}

test('a JPEG keeps its pixels, its colours and the way up, and nothing else', async () => {
  const body = await noted(picture()).jpeg({ progressive: true }).toBuffer();
  // A phone puts a film behind the picture, and a small copy in front of it.
  const thumbnail = Buffer.concat([Buffer.from([0xff, 0xe0, 0, 19]), Buffer.from('JFXX\0\x10Olive Owner')]);
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 13]), Buffer.from('SERIAL-4711')]);
  const whole = Buffer.concat([body.subarray(0, 2), thumbnail, comment, body.subarray(2), Buffer.from('trailing film')]);
  const clean = await assertClean('image/jpeg', whole);
  assert.equal((await sharp(clean).metadata()).orientation, 6);
  assert.ok((await sharp(clean).metadata()).exif.length < 60);
});

test('an upright JPEG keeps no note at all', async () => {
  const clean = await assertClean('image/jpeg', await noted(picture(), 1).jpeg().toBuffer());
  assert.equal((await sharp(clean).metadata()).exif, undefined);
});

test('the small copy in the first section goes, the shape of the dots stays', async () => {
  const made = await picture().jpeg().toBuffer();
  const plain = Buffer.from('ffe000104a46494600010100000100010000', 'hex');
  const body = made.includes('JFIF') ? made : Buffer.concat([made.subarray(0, 2), plain, made.subarray(2)]);
  const at = body.indexOf('JFIF') - 4;
  const tiny = Buffer.from(body.subarray(at, at + 18));
  tiny.writeUInt16BE(16 + 9, 2);
  tiny[16] = 3;
  tiny[17] = 1;
  const whole = Buffer.concat([body.subarray(0, at), tiny, Buffer.from('GPSSECRET'), body.subarray(at + 18)]);
  assert.ok(withoutPrivateParts('image/jpeg', whole).equals(body));
});

test('a JPEG cut short is kept as far as it goes', async () => {
  const body = await noted(picture()).jpeg().toBuffer();
  const clean = withoutPrivateParts('image/jpeg', body.subarray(0, body.length - 40));
  assert.deepEqual(says(clean), []);
  assert.equal((await sharp(clean, { failOn: 'none' }).metadata()).width, 48);
});

test('a PNG keeps its pixels, its colours and the way up', async () => {
  const body = await noted(picture()).png().toBuffer();
  const data = 'Author\0Olive Owner';
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(`tEXt${data}`, 4, 'latin1');
  const whole = Buffer.concat([body.subarray(0, 33), chunk, body.subarray(33), Buffer.from('trailing film')]);
  const clean = await assertClean('image/png', whole);
  assert.equal((await sharp(clean).metadata()).orientation, 6);
});

test('a WebP keeps its pixels, its colours and the way up', async () => {
  const clean = await assertClean('image/webp', await noted(picture()).webp({ lossless: true }).toBuffer());
  assert.equal(clean.readUInt32LE(4), clean.length - 8);
  assert.equal((await sharp(clean).metadata()).orientation, 6);
});

test('an AVIF is written over where it stands', async () => {
  const body = await noted(picture(), 1).avif({ lossless: true }).toBuffer();
  const clean = await assertClean('image/avif', body);
  assert.equal(clean.length, body.length);
});

test('an AVIF that cannot be followed is not passed on', async () => {
  const body = await noted(picture(), 1).avif().toBuffer();
  body.write('xxxx', body.indexOf('iloc'));
  assert.equal(withoutPrivateParts('image/avif', body), null);
});

const frames = (format, notes = (image) => image) =>
  notes(sharp(
    Buffer.concat(['ff0000', '00ff00', '0000ff'].map((hex) => Buffer.alloc(16 * 16 * 3, Buffer.from(hex, 'hex')))),
    { raw: { width: 16, height: 48, channels: 3, pageHeight: 16 } },
  ))[format]({ delay: [100, 100, 100], loop: 0 }).toBuffer();

test('a moving GIF and a moving WebP go on moving', async () => {
  const gif = await frames('gif');
  const note = Buffer.concat([Buffer.from([0x21, 0xfe, 11]), Buffer.from('Olive Owner'), Buffer.from([0])]);
  const head = 13 + (gif[10] & 0x80 ? 3 * 2 ** ((gif[10] & 7) + 1) : 0);
  const whole = Buffer.concat([gif.subarray(0, head), note, gif.subarray(head), Buffer.from('trailing film')]);
  assert.ok(withoutPrivateParts('image/gif', whole).equals(gif));
  assert.equal(withoutPrivateParts('image/gif', gif), gif);

  const webp = await frames('webp', (image) => image.withExif({ IFD0: { Artist: 'Olive Owner' } }));
  assert.deepEqual(says(webp), ['Olive Owner']);
  const clean = withoutPrivateParts('image/webp', webp);
  assert.deepEqual(says(clean), []);
  const [before, after] = await Promise.all([webp, clean].map((body) => pixels(body, { animated: true })));
  assert.equal((await sharp(clean, { animated: true }).metadata()).pages, 3);
  assert.ok(before.data.equals(after.data));
});

test('a file made of millions of tiny sections is refused quickly', () => {
  const pair = Buffer.from([0xff, 0xdb, 0, 2, 0xff, 0xe5, 0, 2]);
  const body = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(pair.length * 2_000_000, pair)]);
  const from = performance.now();
  assert.equal(withoutPrivateParts('image/jpeg', body), null);
  assert.ok(performance.now() - from < 1000);
});

test('anything that is not such a picture is passed through', () => {
  const body = Buffer.from('<svg/>');
  assert.equal(withoutPrivateParts('image/svg+xml', body), body);
});
