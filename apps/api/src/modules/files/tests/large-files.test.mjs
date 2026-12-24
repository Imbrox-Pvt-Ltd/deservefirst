/**
 * Files · tests/large-files.test.mjs
 * A video goes through the disk and not through memory, in and out.
 *
 * Real files under a temporary directory, with the real provider and spool.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test, { after, before } from 'node:test';

import { FileDelivery, FileService, receiveUpload } from '../../../../dist/modules/files/application/index.js';
import { publicFileUrl, storageConfigFromEnv } from '../../../../dist/modules/files/config/index.js';
import { DiskSpool, LocalStorageProvider } from '../../../../dist/modules/files/infrastructure/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

const MB = 1024 * 1024;
const LIMITS = { maxBytes: 2 * MB, maxVideoBytes: 6 * MB };
let root;
let spool;
let storage;

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'df-large-'));
  spool = new DiskSpool(join(root, 'spool'), 0);
  storage = new LocalStorageProvider({ root: join(root, 'data'), prefix: '', publicBaseUrl: 'http://x' }, 'secret');
});
after(() => rm(root, { recursive: true, force: true }));

const waiting = () => readdir(join(root, 'spool'));
const HEAD = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(12)]);
/** A video by its first bytes, in pieces like a network's. */
const video = (bytes, fill = 7) => {
  const data = Buffer.alloc(8);
  data.writeUInt32BE(bytes - HEAD.length);
  data.write('mdat', 4);
  const whole = Buffer.concat([HEAD, data, Buffer.alloc(bytes - HEAD.length - 8, fill)]);
  return { whole, stream: () => Readable.from(pieces(whole)) };
};
function* pieces(whole) {
  yield whole.subarray(0, 10);
  for (let at = 10; at < whole.length; at += 65_536) yield whole.subarray(at, at + 65_536);
}
const text = async (stream) => Buffer.concat(await stream.toArray());

function library({ fails = () => false } = {}) {
  const rows = new Map();
  let next = 0;
  const files = {
    nextId: () => `aaaaaaaa-1111-4111-8111-${String((next += 1)).padStart(12, '0')}`,
    get: async (id) => rows.get(id) ?? null,
    insert: async (id, row) => {
      if (fails()) throw new Error('database down');
      rows.set(id, { id, status: 'ready', version: 1, clean: true, focalPoint: null, createdAt: '', ...row });
      return rows.get(id);
    },
    change: async (id, version, { contents, ...changes }) => {
      if (fails()) throw new Error('database down');
      rows.set(id, { ...rows.get(id), ...changes, ...contents, version: version + 1 });
      return true;
    },
    markUnclean: async () => {},
    totalBytes: async () => 0,
  };
  const service = new FileService('s1', files, storage,
    (store, key, version) => publicFileUrl({ publicBaseUrl: 'http://x' }, store, key, version), { limits: LIMITS, spool });
  const delivery = new FileDelivery(storage, null, async (_store, key) =>
    [...rows.values()].find((row) => key.startsWith(`files/${row.id}-`)) ?? null, async () => 'open');
  const get = (key, extra = {}) => delivery.deliver({ storeId: 's1', key, query: new URLSearchParams(), ...extra });
  return { service, get };
}

test('a video over the ordinary limit goes to disk, and comes back whole and in part', async () => {
  const { service, get } = library();
  const { whole, stream } = video(5 * MB);
  const received = await receiveUpload(stream(), LIMITS, spool);
  assert.equal(Buffer.isBuffer(received), false);
  assert.equal(received.size, whole.length);
  const file = await service.upload({ name: 'clip.mp4', body: received });
  await received.discard();
  assert.deepEqual([file.mimeType, file.sizeBytes], ['video/mp4', whole.length]);
  assert.deepEqual(await waiting(), []);

  const all = await get(file.storageKey, { query: new URLSearchParams({ v: file.contentVersion }) });
  assert.equal(all.status, 200);
  assert.match(all.headers['Cache-Control'], /immutable/);
  assert.ok((await text(all.body)).equals(whole));
  const part = await get(file.storageKey, { range: 'bytes=4-11' });
  assert.deepEqual([part.status, part.headers['Content-Range'], String(await text(part.body))],
    [206, `bytes 4-11/${whole.length}`, 'ftypisom']);
  assert.equal((await get(file.storageKey, { range: `bytes=${whole.length}-` })).status, 416);
  assert.equal((await get(file.storageKey, { ifNoneMatch: all.headers.ETag })).status, 304);
});

test('no spelling of the address has a video read whole', async () => {
  const { service } = library();
  const file = await service.upload({ name: 'clip.mp4', body: await receiveUpload(video(3 * MB).stream(), LIMITS, spool) });
  const never = { get: async (_store, key) => { if (key === file.storageKey) throw new Error('read whole'); return null; } };
  const guarded = new FileDelivery(Object.assign(Object.create(storage), never), null, async () => file, async () => 'open');
  for (const key of [file.storageKey, file.storageKey.replace('.mp4', '.png'), file.storageKey.replace('.mp4', '.MP4')]) {
    const answer = await guarded.deliver({ storeId: 's1', key, query: new URLSearchParams() });
    assert.equal(answer.headers['Content-Type'], 'video/mp4');
    answer.body.destroy();
  }
});

test('each kind has its own limit, and a refusal leaves nothing waiting', async () => {
  await assert.rejects(receiveUpload(video(7 * MB).stream(), LIMITS, spool),
    (error) => error.reason === 'files.error.tooLarge' && error.params.megabytes === 6);
  await assert.rejects(receiveUpload(Readable.from(pieces(Buffer.alloc(3 * MB, 97))), LIMITS, spool),
    (error) => error.params.megabytes === 2);
  const broken = Readable.from((async function* () { yield* pieces(video(MB).whole); throw new Error('gone'); })());
  await assert.rejects(receiveUpload(broken, LIMITS, spool), /gone/);
  assert.deepEqual(await waiting(), []);
  assert.equal((await receiveUpload(undefined, LIMITS, spool)).length, 0);
});

test('a video whose replacement fails is put back', async () => {
  let down = false;
  const { service, get } = library({ fails: () => down });
  const first = video(3 * MB, 1);
  const file = await service.upload({ name: 'clip.mp4', body: await receiveUpload(first.stream(), LIMITS, spool) });
  down = true;
  const second = await receiveUpload(video(4 * MB, 2).stream(), LIMITS, spool);
  await assert.rejects(service.replace(file.id, second, undefined, PUBLISHER), /database down/);
  await second.discard();
  assert.ok((await text((await get(file.storageKey)).body)).equals(first.whole));
  assert.deepEqual(await waiting(), []);
});

test('a full disk refuses the upload, and what a crash left is swept', async () => {
  const full = new DiskSpool(join(root, 'spool'), Number.MAX_SAFE_INTEGER);
  await assert.rejects(receiveUpload(video(3 * MB).stream(), LIMITS, full), (error) => error.reason === 'files.error.serverFull');
  const old = join(root, 'spool', 'left.upload');
  await writeFile(old, 'x');
  await utimes(old, 1, 1);
  await (await receiveUpload(video(3 * MB).stream(), LIMITS, spool)).discard();
  assert.deepEqual(await waiting(), []);
});

test('the limit is configurable, and one that means nothing stops the start', () => {
  assert.equal(storageConfigFromEnv({}).maxVideoBytes, 1024 * MB);
  assert.equal(storageConfigFromEnv({ STORAGE_MAX_VIDEO_BYTES: '52428800' }).maxVideoBytes, 50 * MB);
  for (const value of ['1GB', '5', '2147483648', '-1']) {
    assert.throws(() => storageConfigFromEnv({ STORAGE_MAX_VIDEO_BYTES: value }), /STORAGE_MAX_VIDEO_BYTES/);
  }
});
