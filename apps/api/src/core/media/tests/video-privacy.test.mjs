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

import { overwritten, privatePartsOfVideo } from '../../../../dist/core/media/index.js';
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

/** ftyp, then the film's data, then the index with everything a phone adds. */
function film() {
  const type = box('ftyp', 'qt  ', u32(0));
  const at = type.length + 8;
  const data = box('mdat', 'PICTURE1', 'POSITION-A', 'PICTURE2', 'POSITION-B', 'SOUND');
  const index = box('moov', box('mvhd', 'length'),
    track('vide', '\xa9nam SECRET', [8, 8], [at, at + 18]),
    track('soun', 'SECRET', [5], [at + 36]),
    track('meta', 'SECRET', [10, 10], [at + 8, at + 26]),
    box('udta', box('\xa9xyz', '+48.8583+002.2944/ SECRET')),
    box('meta', 'com.apple SECRET'));
  return Buffer.concat([type, data, index, box('uuid', 'SECRET')]);
}
const patchesOf = (body) => privatePartsOfVideo(async (from, length) => body.subarray(from, from + length), body.length);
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

test('an index too large to hold is not vouched for', async () => {
  const size = 65 * 1024 * 1024;
  const body = Buffer.concat([u32(size), Buffer.from('moov')]);
  assert.equal(await privatePartsOfVideo(async (from, length) => body.subarray(from, from + length), size), null);
});

test('an upload is cleaned on disk, and its hash is of what is there', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'df-clean-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const spool = new DiskSpool(folder, 0);
  const waiting = await spool.receive(Readable.from([film()]), 1e6);
  const clean = await spool.clean(waiting);
  const bytes = await readFile(clean.path);
  assert.equal(bytes.includes('SECRET'), false);
  assert.notEqual(clean.sha256, waiting.sha256);
  assert.equal((await spool.receive(Readable.from([bytes]), 1e6)).sha256, clean.sha256);
});
