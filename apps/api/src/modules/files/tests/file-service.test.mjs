/**
 * Files · tests/file-service.test.mjs
 * Two systems, one outcome: bytes and rows never disagree after a failure.
 *
 * In-memory stand-ins, so each failure can be caused exactly where it matters.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { FileDelivery, FileService, createServingGate, withCurrentVersions } from '../../../../dist/modules/files/application/index.js';
import { publicFileUrl } from '../../../../dist/modules/files/config/index.js';
import { fileIdOfKey } from '../../../../dist/modules/files/domain/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true, reads: () => true };

const png = (width, height, tail = '') => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12);
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  if (tail === '') return head;
  const data = Buffer.alloc(12 + tail.length);
  data.writeUInt32BE(tail.length);
  data.write(`IDAT${tail}`, 4);
  return Buffer.concat([head, data]);
};

function setup({ quota = null, usage = [] } = {}) {
  const objects = new Map();
  const rows = new Map();
  const events = [];
  let next = 0;
  const storage = {
    async put(_store, key, body) { objects.set(key, body); return {}; },
    async get(_store, key) { return objects.get(key) ?? null; },
    async sizeOf(_store, key) { return objects.get(key)?.length ?? null; },
    async delete(_store, key) { objects.delete(key); },
  };
  const files = {
    fail: false,
    nextId: () => `id-${(next += 1)}`,
    async get(id) { return rows.get(id) ?? null; },
    async insert(id, row) {
      if (this.fail) throw new Error('database down');
      const file = { id, status: 'ready', version: 1, focalPoint: null, createdAt: '', ...row };
      rows.set(id, file);
      return file;
    },
    async change(id, version, { contents, ...changes }) {
      if (this.fail) throw new Error('database down');
      const row = rows.get(id);
      if (!row || row.version !== version || this.raced) return false;
      rows.set(id, { ...row, ...changes, ...contents, version: version + 1 });
      return true;
    },
    async softDelete(id) { rows.delete(id); },
    async markBytes() {},
    async markUnclean() {},
    async list({ ids } = {}) { return [...rows.values()].filter((row) => !ids?.in || ids.in.includes(row.id)); },
    async totalBytes() { return [...rows.values()].reduce((sum, row) => sum + row.sizeBytes, 0); },
  };
  const service = new FileService('s1', files, storage,
    (store, key, version) => publicFileUrl({ publicBaseUrl: 'http://x' }, store, key, version),
    { quota: async () => quota, usage, emit: async (type) => { events.push(type); } });
  return { service, objects, rows, files, storage, events };
}

test('what is stored is what the bytes are, not what the sender said', async () => {
  const { service } = setup();
  const file = await service.upload({ name: 'photo.html', mimeType: 'text/html', body: png(3, 2) });
  assert.equal(file.mimeType, 'image/png');
  assert.match(file.url, /^http:\/\/x\/files\/s1\/files\/id-1-photo-html\.png\?v=[0-9a-f]{16}$/);
  assert.deepEqual([file.width, file.height], [3, 2]);
});

test('a failed row leaves no bytes behind', async () => {
  const { service, objects, files } = setup();
  files.fail = true;
  await assert.rejects(service.upload({ name: 'a.png', body: png(1, 1) }), /database down/);
  assert.equal(objects.size, 0);
});

test('replacing keeps the address and changes only its version', async () => {
  const { service, events } = setup();
  const before = await service.upload({ name: 'a.png', body: png(1, 1) });
  const after = await service.replace(before.id, png(5, 4), undefined, PUBLISHER);
  assert.equal(after.url.split('?')[0], before.url.split('?')[0]);
  assert.notEqual(after.url, before.url);
  assert.deepEqual([after.width, after.height], [5, 4]);
  assert.deepEqual(events, ['files.file.uploaded', 'files.file.replaced']);
});

test('a replacement of another type, or one that lost a race, changes nothing', async () => {
  const { service, objects, files } = setup();
  const file = await service.upload({ name: 'a.png', body: png(1, 1) });
  const held = () => String(objects.get(file.storageKey));
  const original = held();
  await assert.rejects(service.replace(file.id, Buffer.from('GIF89a\x02\0\x02\0\0\0', 'latin1'), undefined, PUBLISHER), /same type/);
  // Text is storable, only not in place of a picture, and the refusal says so.
  await assert.rejects(service.replace(file.id, Buffer.from('notes'), undefined, PUBLISHER), (error) => error.reason === 'files.error.sameType');
  await assert.rejects(service.replace(file.id, png(2, 2), 7, PUBLISHER), (error) => error.status === 409);
  files.raced = true;
  await assert.rejects(service.replace(file.id, png(2, 2), undefined, PUBLISHER), (error) => error.status === 409);
  files.raced = false;
  files.fail = true;
  await assert.rejects(service.replace(file.id, png(2, 2), undefined, PUBLISHER), /database down/);
  assert.equal(held(), original);
});

test('a rename changes the name and nothing an address depends on', async () => {
  const { service, objects } = setup();
  const file = await service.upload({ name: 'a.png', body: png(1, 1) });
  const renamed = await service.describe(file.id, { name: 'b' }, 1, PUBLISHER);
  assert.equal(renamed.name, 'b.png');
  assert.equal(renamed.url, file.url);
  assert.deepEqual([...objects.keys()], [file.storageKey]);
  await assert.rejects(service.describe(file.id, { name: 'c' }, 1, PUBLISHER), (error) => error.status === 409);
});

test('the quota counts what a replacement gives back', async () => {
  const one = png(1, 1).length;
  const { service } = setup({ quota: one + 20 });
  const file = await service.upload({ name: 'a.png', body: png(1, 1) });
  await assert.rejects(service.upload({ name: 'b.png', body: png(1, 1) }), /no room/);
  await service.replace(file.id, png(2, 2, '12345'), undefined, PUBLISHER);
  await assert.rejects(service.replace(file.id, png(2, 2, 'x'.repeat(50)), undefined, PUBLISHER), /no room/);
});

test('a bulk delete reports each file, and one missing does not keep the rest', async () => {
  const { service } = setup();
  const a = await service.upload({ name: 'a.png', body: png(1, 1) });
  const b = await service.upload({ name: 'b.png', body: png(1, 1) });
  assert.deepEqual(await service.removeMany([a.id, 'gone', b.id], PUBLISHER), { deleted: [a.id, b.id], failed: ['gone'] });
  await assert.rejects(service.removeMany(Array(101).fill('x'), PUBLISHER), /100 files/);
});

test('usage is matched to the file it names', async () => {
  const usage = [{ kind: 'post', find: async (_store, files) => files.map((file) => ({ kind: 'post', id: 'p', parentId: 'b', title: 'T', reach: 'live', file })).slice(0, 1) }];
  const { service } = setup({ usage });
  const a = await service.upload({ name: 'a.png', body: png(1, 1) });
  const b = await service.upload({ name: 'b.png', body: png(1, 1) });
  const found = await service.usage([a.id, b.id], PUBLISHER);
  assert.deepEqual(found.map((entry) => entry.usedIn.length), [1, 0]);
  assert.equal('file' in found[0].usedIn[0], false);
  assert.equal(found[0].usedIn[0].title, 'T');
  const [unnamed] = await service.usage([a.id], { ...PUBLISHER, reads: () => false });
  assert.deepEqual(unnamed.usedIn, [{ kind: 'post', id: 'p', parentId: 'b', title: null, reach: 'live' }]);
});

// --- delivery ---------------------------------------------------------------

const deliver = (delivery, extra = {}) =>
  delivery.deliver({ storeId: 's1', key: 'files/a.png', query: new URLSearchParams(), ...extra });

function delivering(engine, focal = null, gate = async () => 'open') {
  const { storage, objects } = setup();
  objects.set('files/a.png', png(100, 50));
  objects.set('files/a.svg', Buffer.from('<svg/>'));
  return new FileDelivery(storage, engine, async () => (focal ? { focalPoint: focal, mimeType: 'image/png', storageKey: 'files/a.png' } : null), gate);
}

test('every file is served as inert bytes', async () => {
  const { headers } = await deliver(delivering(null), { key: 'files/a.svg' });
  assert.equal(headers['Content-Type'], 'image/svg+xml');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.match(headers['Content-Security-Policy'], /default-src 'none'.*sandbox/);
  assert.match(headers['Content-Disposition'], /^inline; filename="a\.svg"$/);
});

test('only the address of these exact bytes is cached for good', async () => {
  const delivery = delivering(null);
  const plain = await deliver(delivery);
  assert.doesNotMatch(plain.headers['Cache-Control'], /immutable/);
  const version = plain.headers.ETag.slice(1, -1);
  const named = await deliver(delivery, { query: new URLSearchParams({ v: version }) });
  assert.match(named.headers['Cache-Control'], /max-age=31536000, immutable/);
  const stale = await deliver(delivery, { query: new URLSearchParams({ v: 'old' }) });
  assert.doesNotMatch(stale.headers['Cache-Control'], /immutable/);
  assert.equal((await deliver(delivery, { ifNoneMatch: `W/"${version}"` })).status, 304);
});

test('a range is answered exactly, and an impossible one refused', async () => {
  const delivery = delivering(null);
  const part = await deliver(delivery, { range: 'bytes=1-3' });
  assert.deepEqual([part.status, String(part.body), part.headers['Content-Range']], [206, 'PNG', 'bytes 1-3/33']);
  assert.equal((await deliver(delivery, { range: 'bytes=99-' })).status, 416);
  assert.equal((await deliver(delivery, { range: 'bytes=-3' })).body.length, 3);
});

test('a sized address without an engine is the original', async () => {
  const answer = await deliver(delivering(null), { query: new URLSearchParams({ width: '10' }) });
  assert.deepEqual([answer.status, answer.headers['Content-Type'], answer.body.length], [200, 'image/png', 33]);
});

test('copies are negotiated, shared and remembered', async () => {
  const made = [];
  const delivery = delivering({ resize: async (_body, variant) => { made.push(variant); return Buffer.from(variant.format); } });
  const query = new URLSearchParams({ width: '10' });
  const [first, again] = await Promise.all([1, 2].map(() => deliver(delivery, { query, accept: 'image/webp,*/*' })));
  assert.equal(first.headers['Content-Type'], 'image/webp');
  assert.equal(first.headers.Vary, 'Accept');
  assert.equal(String(again.body), 'webp');
  await deliver(delivery, { query, accept: 'image/webp' });
  assert.equal(made.length, 1);
  assert.equal((await deliver(delivery, { query, accept: 'image/png' })).headers['Content-Type'], 'image/png');
});

test('a centred crop follows the focal point and is never cached for good', async () => {
  let seen;
  const delivery = delivering({ resize: async (_b, _v, focal) => { seen = focal; return Buffer.from('x'); } }, { x: 10, y: 90 });
  const version = (await deliver(delivery)).headers.ETag.slice(1, -1);
  const query = new URLSearchParams({ width: '10', height: '10', crop: 'center', v: version });
  const answer = await deliver(delivery, { query });
  assert.deepEqual(seen, { x: 10, y: 90 });
  assert.doesNotMatch(answer.headers['Cache-Control'], /immutable/);
});

test('a flood of sizes is bounded, and the overflow still gets a picture', async () => {
  let running = 0;
  let most = 0;
  const delivery = delivering({
    resize: async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 2));
      running -= 1;
      return Buffer.from('small');
    },
  });
  const answers = await Promise.all(
    Array.from({ length: 80 }, (_, index) => deliver(delivery, { query: new URLSearchParams({ width: String(index + 1) }) })),
  );
  assert.equal(most, 2);
  assert.ok(answers.every((answer) => answer.status === 200));
  assert.ok(answers.some((answer) => answer.body.length === 33), 'the overflow is the original');
});

test('an address answers under any name, by the id in it, for this store only', async () => {
  const id = 'aaaaaaaa-1111-4111-8111-111111111111';
  const objects = new Map([[`files/${id}-new.png`, png(7, 7)]]);
  const asked = [];
  const delivery = new FileDelivery({ get: async (_store, key) => objects.get(key) ?? null, sizeOf: async (_store, key) => objects.get(key)?.length ?? null }, null, async (store, key) => {
    asked.push(key);
    return store === 's1' && fileIdOfKey(key) === id ? { storageKey: `files/${id}-new.png`, mimeType: 'image/png' } : null;
  }, async () => 'open');
  assert.equal((await deliver(delivery, { key: `files/${id}-new.png` })).status, 200);
  assert.equal(asked.length, 0, 'the ordinary case asks the database nothing');
  const old = await deliver(delivery, { key: `files/${id}-old.png` });
  assert.deepEqual([old.status, old.body.equals(png(7, 7))], [200, true]);
  assert.equal((await deliver(delivery, { key: `files/${id}-old.png`, storeId: 's2' })).status, 404);
});

test('a page names the version each file has now, and nothing else in it changes', async () => {
  const [one, two] = [1, 2].map((n) => `aaaaaaaa-1111-4111-8111-11111111111${n}`);
  const link = (store, id, version) => `http://x/files/${store}/files/${id}-a.png${version}`;
  const page = (version) =>
    `<img src="${link('s1', one, version)}&amp;width=9">${link('s1', two, '?v=0000000000000000')}${link('s2', one, '?v=0000000000000000')}${link('s1', one, '')}`;
  const asked = [];
  const current = async (ids) => { asked.push(ids); return new Map([[one, 'ffffffffffffffff']]); };
  assert.equal(await withCurrentVersions(page('?v=0000000000000000'), 's1', current), page('?v=ffffffffffffffff'));
  assert.deepEqual(asked, [[one, two]]);
  await withCurrentVersions('<p>no files</p>', 's1', current);
  assert.equal(asked.length, 1, 'a page without files asks nothing');
});

test('a closed gate answers before storage is asked, and is never cached', async () => {
  let read = 0;
  const storage = { get: async () => { read += 1; return png(1, 1); }, sizeOf: async () => png(1, 1).length };
  for (const [state, status] of [['off', 404], ['suspended', 503]]) {
    const delivery = new FileDelivery(storage, null, async () => null, async () => state);
    for (const extra of [{}, { range: 'bytes=0-1' }, { ifNoneMatch: '*' }, { query: new URLSearchParams({ width: '5' }) }]) {
      const answer = await deliver(delivery, extra);
      assert.deepEqual([answer.status, answer.body, answer.headers['Cache-Control']], [status, null, 'no-store']);
    }
  }
  assert.equal(read, 0);
});

test('the gate asks the database once for a page of pictures, and the platform switch every time', async () => {
  const held = new Map();
  let queries = 0;
  let platform = true;
  let status = 'active';
  const gate = createServingGate({
    enabledPlatformWide: async () => platform,
    enabledForStore: async () => { queries += 1; return true; },
    storeStatus: async () => { queries += 1; return status; },
    leftBehind: async () => { queries += 1; return []; },
    isLeftBehind: async () => { queries += 1; return false; },
    remember: async (id, _seconds, compute) => held.get(id) ?? held.set(id, await compute()).get(id),
  });
  for (let index = 0; index < 30; index += 1) assert.equal(await gate('s1', `files/${index}.png`), 'open');
  assert.equal(queries, 3);
  platform = false;
  assert.equal(await gate('s1'), 'off');
  platform = true;
  status = 'paused';
  assert.equal(await gate('s2'), 'suspended');
  status = null;
  assert.equal(await gate('s3'), 'off');
  assert.equal(held.has('s3'), false, 'an invented store is not remembered');
});
