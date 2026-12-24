/**
 * Core · media/tests/video-privacy.test.mjs
 * A film keeps every byte that plays, in its place, and loses its notes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';

import { overwritten, privatePartsOfVideo, withoutPrivateParts } from '../../../../dist/core/media/index.js';
import { DiskSpool } from '../../../../dist/modules/files/infrastructure/index.js';

const box = (type, ...parts) => {
  const body = Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part, 'latin1'))));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const u32 = (...values) => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => out.writeUInt32BE(value, index * 4));
  return out;
};
const track = (kind, note, sizes, chunks) =>
  box('trak', box('tkhd', 'matrix'), box('udta', note),
    box('mdia', box('mdhd', 'time'), box('hdlr', u32(0, 0), kind, u32(0, 0, 0)),
      box('minf', box('stbl', box('stsd', u32(0, 0)), box('stsz', u32(0, 0, sizes.length, ...sizes)),
        box('stsc', u32(0, 1, 1, sizes.length / chunks.length, 1)), box('stco', u32(0, chunks.length, ...chunks))))));

/** ftyp, then whatever is put between, then the film's data, then the index with everything a phone adds. */
function film(...between) {
  const type = Buffer.concat([box('ftyp', 'qt  ', u32(0)), ...between]);
  const at = type.length + 8;
  const data = box('mdat', 'PICTURE1', 'POSITION-A', 'PICTURE2', 'POSITION-B', 'SOUND');
  const index = box('moov', box('mvhd', 'length'),
    track('vide', '\xa9nam SECRET', [8, 8], [at, at + 18]),
    track('soun', 'SECRET', [5], [at + 36]),
    track('meta', 'SECRET', [10, 10], [at + 8, at + 26]),
    box('udta', box('\xa9xyz', '+48.8583+002.2944/ SECRET')),
    box('meta', 'com.apple SECRET'));
  return Buffer.concat([type, data, index, box('uuid', Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex'), 'SECRET')]);
}
const lookedAt = (body) => privatePartsOfVideo(async (from, length) => body.subarray(from, from + length), body.length);
const patchesOf = async (body) => (await lookedAt(body)).patches;
async function written(pieces, at, patches) {
  const out = [];
  for await (const piece of overwritten(Readable.from(pieces.map((part) => Buffer.from(part))), at, patches)) out.push(piece);
  return Buffer.concat(out);
}
const cleaned = async (body) => written([body.subarray(0, 41), body.subarray(41)], 0, await patchesOf(body));

test('the position goes, from the notes and from the track that recorded it', async () => {
  const body = film();
  const clean = await cleaned(body);
  assert.equal(clean.length, body.length);
  for (const secret of ['SECRET', '+48.8583', 'POSITION']) assert.equal(clean.includes(secret), false, secret);
  for (const kept of ['PICTURE1', 'PICTURE2', 'SOUND', 'matrix', 'vide', 'soun', 'length']) {
    assert.equal(clean.indexOf(kept), body.indexOf(kept), `${kept} has not moved`);
  }
  assert.deepEqual(await cleaned(clean), clean, 'cleaning again changes nothing');
  assert.deepEqual([(await lookedAt(body)).checked, (await lookedAt(clean)).checked], [true, true]);
});

test('a part of the film is the same part of the cleaned one', async () => {
  const body = film();
  const clean = await cleaned(body);
  const patches = await patchesOf(body);
  for (const [from, to] of [[0, 9], [30, 60], [100, body.length]]) {
    assert.deepEqual(await written([body.subarray(from, to)], from, patches), clean.subarray(from, to));
  }
});

test('an index that claims other places cannot make anything else disappear', async () => {
  const body = Buffer.concat([
    box('ftyp', 'isom', u32(0)),
    box('moov', box('mvhd', 'length'), track('meta', 'x', [4_000_000_000, 4_000_000_000], [0, 1])),
    box('mdat', 'PICTURE1'),
  ]);
  const clean = await cleaned(body);
  assert.equal(clean.toString('latin1', 0, 12), body.toString('latin1', 0, 12));
  assert.ok(clean.includes('mvhd') && clean.includes('mdat'));
});

test('an index too large to hold is left alone, and that is said', async () => {
  const size = 65 * 1024 * 1024;
  const start = Buffer.concat([u32(size), Buffer.from('moov')]);
  const found = await privatePartsOfVideo(async (from, length) => {
    const part = Buffer.alloc(Math.min(length, size - from));
    if (from < start.length) start.copy(part, 0, from);
    return part;
  }, size);
  assert.deepEqual([found.patches, found.checked], [[], false]);
});

test('an upload is cleaned on disk, and its hash is of what is there', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'df-clean-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const spool = new DiskSpool(folder, 0);
  const waiting = await spool.receive(Readable.from([film()]), 1e6);
  const clean = await spool.clean(waiting);
  const bytes = await readFile(clean.path);
  assert.equal(bytes.includes('SECRET'), false);
  assert.equal(clean.checked, true);
  assert.notEqual(clean.sha256, waiting.sha256);
  assert.equal((await spool.receive(Readable.from([bytes]), 1e6)).sha256, clean.sha256);
});

/** The first top-level box ends here. */
const START = box('ftyp', 'qt  ', u32(0)).length;

test('what nobody here can read stays byte for byte, and that is said', async () => {
  const whole = film();
  const odd = Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]);
  const end = whole.length;
  for (const [what, body, from, to] of [
    // A player steps over it by its size, and plays the rest.
    ['a name nobody can read', film(odd), START, START + 12],
    ['a name nobody knows', film(box('abcd', 'something new')), START, START + 21],
    ['a number nobody knows', film(box('uuid', 'sixteen bytes of', 'SOMETHING')), START, START + 33],
    ['a size that makes no sense', film(Buffer.from([0, 0, 0, 5, 1, 2, 3, 4])), START, end + 8],
    ['a size past the end', film(Buffer.from([0x7f, 0, 0, 0]), Buffer.from('udta')), START, end + 8],
    ['bytes behind the end', Buffer.concat([whole, Buffer.alloc(5000, 5)]), end, end + 5000],
    ['a film that is none', Buffer.concat([whole.subarray(0, START), Buffer.alloc(3000, 5)]), 0, START + 3000],
  ]) {
    const { patches, checked } = await lookedAt(body);
    const clean = await cleaned(body);
    assert.equal(checked, false, what);
    assert.equal(clean.length, body.length, what);
    assert.ok(clean.subarray(from, to).equals(body.subarray(from, to)), what);
    for (const kept of ['PICTURE1', 'PICTURE2', 'SOUND', 'matrix']) assert.equal(clean.indexOf(kept), body.indexOf(kept), `${what}: ${kept}`);
    assert.equal(patches.length > 0, to < body.length || from >= end, `${what}: the notes that can be read still go`);
  }
  const zeros = Buffer.concat([whole, Buffer.alloc(3000)]);
  assert.equal((await lookedAt(zeros)).checked, true, 'zeros say nothing');
});

test('the same inside the index', async () => {
  const type = box('ftyp', 'isom', u32(0));
  const at = type.length + 8;
  const make = (...parts) => Buffer.concat([type, box('mdat', 'PICTURE1'),
    box('moov', box('mvhd', 'length'), ...parts, track('vide', 'SECRET', [8], [at]), box('udta', 'SECRET'))]);
  for (const part of [Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]), box('zzzz', 'unknown'), Buffer.from([0, 0, 0, 3, 1, 2, 3, 4])]) {
    const body = make(part);
    const clean = await cleaned(body);
    assert.equal((await lookedAt(body)).checked, false);
    assert.ok(clean.includes(part));
    for (const kept of ['PICTURE1', 'matrix', 'stco']) assert.equal(clean.indexOf(kept), body.indexOf(kept));
  }
  assert.equal((await lookedAt(make())).checked, true);
});

test('chapters, a turn all around, and a still picture are not notes', async () => {
  const round = box('uuid', Buffer.from('ffcc8263f8554a938814587a02521fdd', 'hex'), 'spherical');
  const still = box('meta', u32(0), box('hdlr', u32(0, 0), 'pict', u32(0, 0, 0)), 'STILL');
  const body = Buffer.concat([film(), still]);
  const index = Buffer.concat([box('ftyp', 'isom', u32(0)), box('moov', box('mvhd', 'length'), round,
    box('udta', box('chpl', 'Chapter one'), box('\xa9xyz', 'SECRET')))]);
  const clean = await cleaned(index);
  assert.ok(clean.includes('spherical') && clean.includes('Chapter one') && !clean.includes('SECRET'));
  assert.ok((await cleaned(body)).includes('STILL'));
  assert.equal((await lookedAt(body)).checked, false);
});

test('a track of positions that claims the pictures too takes nothing with it', async () => {
  const type = box('ftyp', 'isom', u32(0));
  const at = type.length + 8;
  const body = Buffer.concat([type, box('mdat', 'PICTURE1', 'POSITION-A'),
    box('moov', box('mvhd', 'length'), track('vide', 'x', [8], [at]), track('meta', 'x', [14], [at + 4]))]);
  const clean = await cleaned(body);
  assert.ok(clean.includes('PICTURE1') && clean.includes('POSITION-A'));
  assert.equal((await lookedAt(body)).checked, false);
});

test('a note whose size is wrong does not take the pictures with it', async () => {
  // Players do not walk the boxes for a sample: the index says where it lies.
  for (const name of ['free', 'udta', 'skip']) {
    const body = film(box(name, 'nothing'));
    body.writeUInt32BE(15 + 40, START);
    const clean = await cleaned(body);
    for (const kept of ['PICTURE1', 'PICTURE2', 'SOUND']) assert.equal(clean.indexOf(kept), body.indexOf(kept), `${name}: ${kept}`);
    assert.equal((await lookedAt(body)).checked, false);
  }
});

test('a film that does not come, or only in part, is an error and not an unreadable film', async () => {
  for (const body of [film(), film(Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]))]) {
    let reads = 0;
    await privatePartsOfVideo(async (from, length) => { reads += 1; return body.subarray(from, from + length); }, body.length);
    for (let bad = 1; bad <= reads; bad += 1) {
      for (const answer of [async () => { throw new Error('refused'); }, async (part) => part.subarray(0, -1), async () => Buffer.alloc(0)]) {
        let at = 0;
        await assert.rejects(privatePartsOfVideo(async (from, length) => {
          const part = body.subarray(from, from + length);
          return (at += 1) === bad ? answer(part) : part;
        }, body.length), `read ${bad}`);
      }
    }
  }
});

test('a note beside one that cannot be touched still goes', async () => {
  const body = film(box('free', 'SHOWN'));
  // The index sends the player into the box that is named unused.
  body.writeUInt32BE(START + 6, body.indexOf('stco') + 12);
  const clean = await cleaned(body);
  assert.equal((await lookedAt(body)).checked, false);
  assert.deepEqual(clean.subarray(0, START + 13), body.subarray(0, START + 13));
  assert.equal(clean.includes('SECRET'), false);
});

test('a note whose end cannot be found stays, on every level', async () => {
  const whole = Buffer.concat([film(), box('free', 'NOTES OF SOMEBODY'), box('free', 'x')]);
  assert.equal((await cleaned(whole)).includes('SOMEBODY'), false);
  for (const [name, words] of [['NOTES OF SOMEBODY', 'NOTES OF SOMEBODY'], ['com.apple SECRET', 'com.apple SECRET']]) {
    const broken = Buffer.from(whole);
    const at = broken.indexOf(name) - 8;
    broken.writeUInt32BE(broken.readUInt32BE(at) - 5, at);
    const clean = await cleaned(broken);
    assert.ok(clean.includes(words), name);
    assert.equal((await lookedAt(broken)).checked, false, name);
  }
});

test('a film in memory is cleaned as one on disk', async () => {
  for (const body of [film(), film(Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]))]) {
    const { body: clean, checked } = withoutPrivateParts('video/quicktime', body);
    assert.deepEqual(clean, await cleaned(body));
    assert.equal(checked, (await lookedAt(body)).checked);
    assert.ok(withoutPrivateParts('video/mp4', Buffer.from(body), { reuse: true }).body.equals(clean));
  }
});

test('one damaged byte never costs a byte outside the notes', async () => {
  const whole = film();
  const clean = await cleaned(whole);
  // Behind the last track there is nothing else, sizes included.
  const note = [...whole].map((byte, at) => byte !== clean[at] || byte === 0 || at >= whole.lastIndexOf('udta', whole.indexOf('+48')) - 4);
  const lost = [];
  for (let at = 0; at < whole.length; at += 1) {
    for (const value of [0, 1, 8, 0x20, 0x7f, 0xff, whole[at] ^ 1]) {
      const body = Buffer.from(whole);
      body[at] = value;
      const result = await cleaned(body);
      assert.equal(result.length, body.length);
      for (const kept of ['PICTURE1', 'PICTURE2', 'SOUND', 'length', 'matrix']) {
        const from = whole.indexOf(kept);
        assert.ok(result.subarray(from, from + kept.length).equals(body.subarray(from, from + kept.length)), `${kept}, ${value} at ${at}`);
      }
      result.forEach((byte, place) => {
        if (byte !== body[place] && !note[place]) lost.push([at, value, place]);
      });
    }
  }
  assert.deepEqual(lost, []);
});
