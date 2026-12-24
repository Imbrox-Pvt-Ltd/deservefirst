/**
 * Core · media/tests/picture-privacy.test.mjs
 * What a picture says about its photographer goes; what it looks like stays.
 *
 * Every file is a real one, made and read back by the image library, so that
 * "looks the same" means the same pixels and not the same intentions.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';
import { crc32 } from 'node:zlib';

import { samePicture, withoutPrivateParts as clean } from '../../../../dist/core/media/index.js';

const web = createRequire(new URL('../../../../../web/package.json', import.meta.url));
const sharp = createRequire(web.resolve('next/package.json'))('sharp');

const SECRETS = ['GPSSECRET', 'SERIAL-4711', 'Olive Owner', 'xmpSecret', 'BEHIND'];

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

/** Where nothing in the file is left unread. */
const withoutPrivateParts = (type, body, options) => {
  const { body: result, checked } = clean(type, body, options);
  assert.equal(checked, true, 'every part was read');
  return result;
};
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
  const whole = Buffer.concat([body.subarray(0, 2), thumbnail, comment, body.subarray(2), Buffer.alloc(64)]);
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
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  const whole = Buffer.concat([body.subarray(0, 33), chunk, body.subarray(33)]);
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

test('an AVIF that cannot be followed stays as it is, and that is said', async () => {
  const body = await noted(picture(), 1).avif().toBuffer();
  body.write('xxxx', body.indexOf('iloc'));
  assert.deepEqual(clean('image/avif', body), { body, checked: false });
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
  const whole = Buffer.concat([gif.subarray(0, head), note, gif.subarray(head)]);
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

test('a file made of millions of tiny sections is left alone quickly', () => {
  const pair = Buffer.from([0xff, 0xdb, 0, 2, 0xff, 0xe5, 0, 2]);
  const body = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(pair.length * 2_000_000, pair)]);
  const from = performance.now();
  assert.deepEqual(clean('image/jpeg', body), { body, checked: false });
  assert.ok(performance.now() - from < 1000);
});

test('anything that is not such a picture is passed through', () => {
  const body = Buffer.from('<svg/>');
  assert.equal(withoutPrivateParts('image/svg+xml', body), body);
});

// --- what cannot be read stays ------------------------------------------------------

const u16 = (value) => Buffer.from([value >> 8, value & 255]);
const segment = (marker, ...parts) => {
  const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
  return Buffer.concat([Buffer.from([0xff, marker]), u16(body.length + 2), body]);
};
const within = (body, ...parts) => Buffer.concat([body.subarray(0, 2), ...parts, body.subarray(2)]);

test('what nobody here knows stays byte for byte, and that is said', async () => {
  const jpeg = await picture().jpeg().toBuffer();
  const png = await picture().png().toBuffer();
  const webp = await picture().webp().toBuffer();
  const gif = await frames('gif');
  const chunk = Buffer.from([0, 0, 0, 4, ...Buffer.from('abCd'), 1, 2, 3, 4, 0, 0, 0, 0]);
  const riff = Buffer.concat([webp, Buffer.from('ABCD\x04\0\0\0data', 'latin1')]);
  riff.writeUInt32LE(riff.length - 8, 4);
  for (const [type, body] of [
    ['image/jpeg', within(jpeg, segment(0xe7, 'UNHEARD OF'))],
    ['image/jpeg', Buffer.concat([jpeg, Buffer.from('BEHIND')])],
    ['image/jpeg', within(jpeg, segment(0xe1, 'Exif\0\0', 'broken note of a camera'))],
    ['image/png', Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)])],
    ['image/png', Buffer.concat([png, Buffer.from('BEHIND the end')])],
    ['image/webp', riff],
    ['image/webp', Buffer.concat([webp, Buffer.from('BEHIND the end')])],
    ['image/gif', Buffer.concat([gif.subarray(0, -1), Buffer.from('\x21\xff\x0bUNHEARD1.0 \x02ab\0;', 'latin1')])],
    ['image/gif', Buffer.concat([gif, Buffer.from('BEHIND')])],
  ]) {
    const { body: result, checked } = clean(type, body);
    assert.equal(result, body, `${type} is the same buffer`);
    assert.equal(checked, false, type);
  }
});

test('a note is still taken out of a file with an unknown part in it', async () => {
  const body = within(await noted(picture()).jpeg().toBuffer(), segment(0xe7, 'UNHEARD OF'));
  const { body: result, checked } = clean('image/jpeg', body);
  assert.deepEqual([says(result), checked, result.includes('UNHEARD OF')], [[], false, true]);
});

const HDR = 'http://ns.adobe.com/hdr-gain-map/1.0/';
const CAMERA = 'http://ns.google.com/photos/1.0/camera/';
const xmp = (attributes, inside = '') => segment(0xe1, 'http://ns.adobe.com/xap/1.0/\0',
  `<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="xmpSecret"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
  `<rdf:Description rdf:about="" xmlns:hdrgm="${HDR}" xmlns:GCamera="${CAMERA}" xmlns:dc="http://purl.org/dc/elements/1.1/" ${attributes}>` +
  `<dc:creator><rdf:Seq><rdf:li>Olive Owner</rdf:li></rdf:Seq></dc:creator>${inside}</rdf:Description></rdf:RDF></x:xmpmeta>`);
/** The section that says where the other pictures of a file lie. */
const placesOf = (...others) => {
  const tiff = Buffer.alloc(26 + others.length * 16);
  tiff.write('MM\0*\0\0\0\x08\0\x01\xb0\x02\0\x07', 'latin1');
  tiff.writeUInt32BE(others.length * 16, 14);
  tiff.writeUInt32BE(26, 18);
  others.forEach(([kind, length, from], index) => [kind, length, from].forEach((value, at) => tiff.writeUInt32BE(value, 26 + index * 16 + at * 4)));
  return segment(0xe2, 'MPF\0', tiff);
};

test('a brighter version behind a photo stays where it is, and shows the same', async () => {
  const main = within(await noted(picture()).jpeg().toBuffer(), xmp('hdrgm:Version="1.0" dc:source="xmpSecret"'));
  const map = within(await noted(picture()).greyscale().jpeg().toBuffer(), xmp('hdrgm:Version="1.0" hdrgm:GainMapMax="2.5"'));
  const start = main.length + placesOf([0, 0, 0], [0, 0, 0]).length;
  const base = 2 + 8;
  const whole = Buffer.concat([within(main, placesOf([0x030000, main.length, 0], [0, map.length, start - base])), map]);
  assert.ok(whole.subarray(start).equals(map));

  const result = withoutPrivateParts('image/jpeg', whole);
  assert.equal(result.length, whole.length, 'nothing has moved');
  assert.deepEqual(says(result), []);
  for (const words of ['hdrgm:Version="1.0"', 'hdrgm:GainMapMax="2.5"', 'MPF']) assert.ok(result.includes(words), words);
  for (const [before, after] of [[whole, result], [map, result.subarray(start)]]) {
    const [one, other] = await Promise.all([pixels(before), pixels(after)]);
    assert.ok(one.data.equals(other.data));
  }
  assert.equal(withoutPrivateParts('image/jpeg', result), result, 'cleaning again changes nothing');
  assert.ok(withoutPrivateParts('image/jpeg', Buffer.from(whole), { reuse: true }).equals(result));
});

test('a large copy for previews goes: it can show what was cropped away', async () => {
  const main = await picture().jpeg().toBuffer();
  const preview = await noted(picture()).jpeg().toBuffer();
  const start = main.length + placesOf([0, 0, 0]).length;
  const whole = Buffer.concat([within(main, placesOf([0x010002, preview.length, start - 10])), preview]);
  assert.ok(withoutPrivateParts('image/jpeg', whole).equals(main));
});

test('the film behind a photo stays, without where it was taken', async () => {
  const box = (type, ...parts) => {
    const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const film = Buffer.concat([box('ftyp', 'isom', Buffer.alloc(4)), box('mdat', 'MOVING'),
    box('moov', box('mvhd', 'length'), box('udta', box('loci', 'GPSSECRET')))]);
  const main = within(await noted(picture()).jpeg().toBuffer(), xmp(`GCamera:MotionPhoto="1" GCamera:HdrPlusMakernote="SERIAL-4711"`));
  const whole = Buffer.concat([main, film]);
  const result = withoutPrivateParts('image/jpeg', whole);
  assert.deepEqual([result.length, says(result)], [whole.length, []]);
  assert.ok(result.includes('GCamera:MotionPhoto="1"') && result.includes('MOVING'));
  // Between the two a phone may write marks of its own.
  const marked = clean('image/jpeg', Buffer.concat([main, Buffer.from('\0\0\x30\x0aMotionPhoto_Data', 'latin1'), film]));
  assert.deepEqual([says(marked.body), marked.checked, marked.body.includes('MotionPhoto_Data')], [[], false, true]);
});

test('a note whose end cannot be found stays, with every byte behind it', async () => {
  const same = (type, broken, said) => {
    const { body, checked } = clean(type, Buffer.from(broken), { reuse: true });
    assert.deepEqual([body.equals(broken), checked], [true, false], said);
  };
  // A GIF's comment that goes on into the picture, wherever that leads.
  const gif = await frames('gif');
  const head = 13 + (gif[10] & 0x80 ? 3 * 2 ** ((gif[10] & 7) + 1) : 0);
  for (let cut = -1; cut < 300; cut += 1) {
    // A zero right behind the words is their end.
    if (gif[head + 1 + cut] === 0) continue;
    same('image/gif', Buffer.concat([gif.subarray(0, head), Buffer.from('\x21\xfe\x04Zoe!', 'latin1'), gif.subarray(head + 1 + cut)]), `gif ${cut}`);
  }
  const jpeg = await picture().jpeg().toBuffer();
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, 11]), Buffer.from('Zoe wrote')]);
  const riff = await picture().webp().toBuffer();
  const xmpChunk = Buffer.concat([Buffer.from('C2PA\x0a\0\0\0', 'latin1'), Buffer.from('Zoe wrote.')]);
  const png = await picture().png().toBuffer();
  const words = Buffer.concat([Buffer.from([0, 0, 0, 9]), Buffer.from('tEXtZoe wrote'), Buffer.alloc(4)]);
  words.writeUInt32BE(crc32(words.subarray(4, -4)), words.length - 4);
  const webpOf = (chunk) => {
    const whole = Buffer.concat([riff.subarray(0, 12), chunk, riff.subarray(12)]);
    whole.writeUInt32LE(whole.length - 8, 4);
    return whole;
  };
  for (const [type, whole, at, write, right] of [
    ['image/jpeg', Buffer.concat([jpeg.subarray(0, 2), comment, jpeg.subarray(2)]), 4, 'writeUInt16BE', 11],
    ['image/webp', webpOf(xmpChunk), 16, 'writeUInt32LE', 10],
    ['image/png', Buffer.concat([png.subarray(0, 33), words, png.subarray(33)]), 33, 'writeUInt32BE', 9],
  ]) {
    assert.equal(clean(type, Buffer.from(whole)).body.includes('Zoe'), false, type);
    for (const wrong of [right - 4, right + 2, right + 6, right + 40]) {
      const broken = Buffer.from(whole);
      broken[write](wrong, at);
      same(type, broken, `${type} ${wrong}`);
    }
  }
});

test('a hundred thousand damaged pictures: none shows anything else, and none is longer or lost', { timeout: 240_000 }, async () => {
  let state = 4711;
  const random = (below) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >> 8) % below;
  };
  const samples = {
    'image/jpeg': [await noted(picture()).jpeg({ progressive: true }).toBuffer(), await noted(picture()).jpeg().toBuffer()],
    'image/png': [await noted(picture()).png().toBuffer()],
    'image/webp': [await noted(picture()).webp({ lossless: true }).toBuffer(), await frames('webp', (image) => image.withExif({ IFD0: { Artist: 'Olive Owner' } }))],
    'image/gif': [await frames('gif')],
    'image/avif': [await noted(picture(), 1).avif().toBuffer()],
  };
  samples['image/jpeg'].push(Buffer.concat([samples['image/jpeg'][1], samples['image/jpeg'][0]]));
  const raw = async (body) => {
    try {
      const { data, info } = await sharp(body, { failOn: 'none', animated: true }).rotate().raw().toBuffer({ resolveWithObject: true });
      return `${info.width}x${info.height} ${createHash('sha1').update(data).digest('hex')}`;
    } catch {
      return 'cannot be drawn';
    }
  };
  let changed = 0;
  let decoded = 0;
  for (const [type, bodies] of Object.entries(samples)) {
    for (let round = 0; round < 20_000; round += 1) {
      const damaged = Buffer.from(bodies[random(bodies.length)]);
      // Mostly near the start, where the parts are named and measured.
      for (let hits = 1 + random(4); hits > 0; hits -= 1) damaged[random(random(2) ? Math.min(400, damaged.length) : damaged.length)] = random(256);
      const body = random(4) === 0 ? damaged.subarray(0, 1 + random(damaged.length)) : damaged;
      const result = clean(type, body);
      const said = `${type}, round ${round}`;
      assert.ok(result.body.length <= body.length, said);
      if (result.body === body) continue;
      changed += 1;
      assert.ok(samePicture(type, body, result.body), said);
      assert.ok(clean(type, Buffer.from(body), { reuse: true }).body.equals(result.body), said);
      // Drawing is what takes long, so it is asked of some.
      if (round % 20 !== 0) continue;
      decoded += 1;
      assert.equal(await raw(result.body), await raw(body), said);
    }
  }
  assert.ok(changed > 20_000 && decoded > 1000, `${changed} changed, ${decoded} drawn`);
});
