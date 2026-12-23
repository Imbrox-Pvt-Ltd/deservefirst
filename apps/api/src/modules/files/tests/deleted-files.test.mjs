/**
 * Files · tests/deleted-files.test.mjs
 * A deleted file stops answering even when storage will not let its bytes go.
 *
 * The real service, gate, cache and delivery; storage and rows are in memory so
 * that one can refuse. Layer: tests.
 */

import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';

import { CacheService, MemoryCacheStore } from '../../../../dist/core/cache/cache.service.js';
import { FileDelivery, FileService, MAX_LEFT_BEHIND, createServingGate } from '../../../../dist/modules/files/application/index.js';
import { fileIdOfKey } from '../../../../dist/modules/files/domain/index.js';

const png = (tail = '') => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head);
  head.write('IHDR', 12);
  head.writeUInt32BE(4, 16);
  head.writeUInt32BE(4, 20);
  return Buffer.concat([head, Buffer.from(tail)]);
};
const pdf = Buffer.from('%PDF-1.4\n%%EOF');
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)]);

function setup() {
  const objects = new Map();
  const rows = new Map();
  const logged = [];
  const at = { refuses: false, questions: 0, clock: 0, beforeChange: null };
  const storage = {
    put: async (_store, key, body) => void objects.set(key, body),
    get: async (_store, key) => objects.get(key) ?? null,
    sizeOf: async (_store, key) => objects.get(key)?.length ?? null,
    read: async (_store, key, { start, end }) => Readable.from([objects.get(key).subarray(start, end + 1)]),
    delete: async (_store, key) => {
      if (at.refuses) throw new Error('storage says no');
      objects.delete(key);
    },
  };
  const live = (id) => (rows.get(id)?.deleted ? null : (rows.get(id) ?? null));
  const set = (id, changes) => void rows.set(id, { ...rows.get(id), ...changes, touched: (at.clock += 1) });
  const waiting = () =>
    [...rows.values()].filter((row) => row.deleted && row.status !== 'removed').sort((a, b) => a.touched - b.touched);
  let next = 0;
  const files = {
    nextId: () => `aaaaaaaa-1111-4111-8111-${String((next += 1)).padStart(12, '0')}`,
    get: async (id) => live(id),
    insert: async (id, row) => {
      set(id, { id, status: 'ready', version: 1, focalPoint: null, createdAt: '', ...row });
      return rows.get(id);
    },
    change: async (id, version, { contents, ...changes }) => {
      await at.beforeChange?.();
      if (live(id)?.version !== version) return false;
      set(id, { ...changes, ...contents, version: version + 1 });
      return true;
    },
    setStatus: async (id, status) => set(id, { status }),
    softDelete: async (id) => set(id, { deleted: true, status: 'removing' }),
    markBytes: async (id, status) => set(id, { status }),
    leftBehind: async (limit) => waiting().slice(0, limit),
    totalBytes: async () => 0,
  };
  const cache = new CacheService(new MemoryCacheStore());
  const gate = createServingGate({
    enabledPlatformWide: async () => true,
    enabledForStore: async () => true,
    storeStatus: async () => 'active',
    leftBehind: async () => {
      at.questions += 1;
      return waiting().length > MAX_LEFT_BEHIND ? null : waiting().map((row) => row.storageKey);
    },
    isLeftBehind: async (_store, key) => {
      at.questions += 1;
      return waiting().some((row) => row.storageKey === key);
    },
    remember: (store, ttlSeconds, compute) => cache.wrap(store, { ttlSeconds, tags: ['t'] }, compute),
  });
  const service = new FileService('s1', files, storage, (_store, key) => key, {
    leftBehind: {
      forgetServed: (store) => cache.forget([store]),
      warn: (message, error) => logged.push(`${message}: ${error.message}`),
    },
  });
  const delivery = new FileDelivery(
    storage, { resize: async () => Buffer.from('small') }, async (_store, key) => live(fileIdOfKey(key)), gate,
  );
  const ask = async (key, extra = {}) =>
    (await delivery.deliver({ storeId: 's1', key, query: new URLSearchParams(), ...extra })).status;
  return { service, ask, objects, rows, logged, at };
}

const WAYS = [{}, { range: 'bytes=0-3' }, { query: new URLSearchParams({ width: '80' }) }, { query: new URLSearchParams({ v: 'x' }) }];

for (const [name, body] of [['a.png', png()], ['a.pdf', pdf], ['a.mp4', mp4]]) {
  test(`${name} stops answering in every way though storage keeps it, and goes on a later try`, async () => {
    const { service, ask, objects, rows, logged, at } = setup();
    const file = await service.upload({ name, body });
    const kept = await service.upload({ name, body });
    // Asked first, so a remembered answer and a finished copy both exist.
    for (const way of WAYS) assert.ok([200, 206].includes(await ask(file.url, way)));

    at.refuses = true;
    await service.remove(file.id);
    assert.equal(objects.has(file.url), true, 'storage still holds it');
    for (const way of WAYS) assert.equal(await ask(file.url, way), 404);
    assert.equal(await ask(file.url.toUpperCase().replace(/^FILES/, 'files')), 404);
    assert.equal(await ask(kept.url), 200, 'its neighbour is untouched');
    assert.match(logged.join(), new RegExp(`${file.id}.*storage says no`));

    assert.deepEqual(await service.removeLeftBehind(), { removed: 0, failed: 1 });
    assert.equal(await ask(file.url), 404);
    at.refuses = false;
    assert.deepEqual(await service.removeLeftBehind(), { removed: 1, failed: 0 });
    assert.deepEqual([objects.has(file.url), rows.get(file.id).status, await ask(file.url)], [false, 'removed', 404]);
    assert.deepEqual(await service.removeLeftBehind(), { removed: 0, failed: 0 });
  });
}

test('archived, restored and replaced files go on answering at their address', async () => {
  const { service, ask, at } = setup();
  const file = await service.upload({ name: 'a.png', body: png() });
  await service.setStatus(file.id, 'archived');
  assert.equal(await ask(file.url), 200);
  await service.setStatus(file.id, 'ready');
  at.refuses = true;
  await service.replace(file.id, png('new'));
  assert.equal(await ask(file.url), 200);
});

test('a file deleted while it is being replaced does not come back', async () => {
  for (const refuses of [false, true]) {
    const { service, ask, objects, at } = setup();
    const file = await service.upload({ name: 'a.png', body: png() });
    at.beforeChange = async () => {
      at.beforeChange = null;
      await service.remove(file.id);
      at.refuses = refuses;
      // The replacement's write landing after the removal.
      objects.set(file.url, png('new'));
    };
    await assert.rejects(service.replace(file.id, png('new')), (error) => error.status === 409);
    assert.equal(await ask(file.url), 404);
    assert.equal(objects.has(file.url), refuses);
    at.refuses = false;
    await service.removeLeftBehind();
    assert.equal(objects.size, 0);
  }
});

test('a page of pictures asks once; past the limit each address is asked about', async () => {
  const { service, ask, rows, at } = setup();
  const file = await service.upload({ name: 'a.png', body: png() });
  for (let index = 0; index < 30; index += 1) await ask(file.url);
  assert.equal(at.questions, 1);

  at.refuses = true;
  const gone = await service.upload({ name: 'b.png', body: png() });
  for (let index = 0; index < MAX_LEFT_BEHIND; index += 1) {
    rows.set(`x${index}`, { deleted: true, status: 'removing', storageKey: `files/x${index}.png`, touched: 0 });
  }
  await service.remove(gone.id);
  assert.deepEqual([await ask(gone.url), await ask(file.url)], [404, 200]);
});

test('a file that never goes does not hold up the others', async () => {
  const { service, at, rows } = setup();
  const [a, b] = [await service.upload({ name: 'a.png', body: png() }), await service.upload({ name: 'b.png', body: png() })];
  at.refuses = true;
  await service.removeMany([a.id, b.id]);
  await service.removeLeftBehind(1);
  at.refuses = false;
  await service.removeLeftBehind(1);
  assert.deepEqual([rows.get(a.id).status, rows.get(b.id).status], ['removing', 'removed']);
});
