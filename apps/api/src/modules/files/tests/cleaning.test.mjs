/**
 * Files · tests/cleaning.test.mjs
 * No way of asking for a file tells where it was made, whenever it was uploaded.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';

import {
  CleaningLine, FileDelivery, FileService, cleanStored,
} from '../../../../dist/modules/files/application/index.js';
import { publicFileUrl } from '../../../../dist/modules/files/config/index.js';
import { versionOf } from '../../../../dist/modules/files/domain/index.js';
import { DiskSpool, LocalStorageProvider } from '../../../../dist/modules/files/infrastructure/index.js';

const PUBLISHER = { userId: null, canPublish: true };
const SECRET = '+48.8583+002.2944';

let root;
let spool;
let storage;
before(async () => {
  root = await mkdtemp(join(tmpdir(), 'df-cleaning-'));
  spool = new DiskSpool(join(root, 'spool'), 0);
  storage = new LocalStorageProvider({ root: join(root, 'data'), prefix: '', publicBaseUrl: 'http://x' }, 'secret');
});
after(() => rm(root, { recursive: true, force: true }));

const box = (type, ...parts) => {
  const body = Buffer.concat(parts.map((part) => (Buffer.isBuffer(part) ? part : Buffer.from(part))));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
/** The smallest things that are read as a photo and as a film. */
const photo = (note = SECRET, fill = 5) => {
  const comment = Buffer.concat([Buffer.from([0xff, 0xfe, 0, note.length + 2]), Buffer.from(note)]);
  const frame = Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 1, 1, 0x11, 0]);
  const scan = Buffer.concat([Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]), Buffer.alloc(64, fill), Buffer.from([0xff, 0xd9])]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), note ? comment : Buffer.alloc(0), frame, scan]);
};
const film = (note = SECRET) =>
  Buffer.concat([box('ftyp', 'isom', Buffer.alloc(4)), box('mdat', 'PICTURES'),
    box('moov', box('mvhd', 'length'), ...(note ? [box('udta', box('\xa9xyz', note))] : []))]);

/** A library whose rows behave as the table does. */
function library() {
  const rows = new Map();
  const waits = (row) => !row.deleted && (row.cleaned === null || (row.cleaned < 0 && row.cleaned > -5));
  const out = (row) => ({ ...row, clean: row.cleaned > 0, unchecked: row.cleaned === 2, tries: Math.max(0, -(row.cleaned ?? 0)) });
  const files = {
    claims: 0,
    nextId: () => crypto.randomUUID(),
    get: async (id) => (rows.has(id) ? out(rows.get(id)) : null),
    insert: async (id, row) => {
      rows.set(id, { id, status: 'ready', version: 1, focalPoint: null, createdAt: '', cleaned: row.unchecked ? 2 : 1, ...row });
      return out(rows.get(id));
    },
    change: async (id, version, { contents, ...changes }) => {
      if (files.raced || rows.get(id).version !== version) return false;
      rows.set(id, { ...rows.get(id), ...changes, ...(contents ? { ...contents, cleaned: contents.unchecked ? 2 : 1 } : {}), version: version + 1 });
      return true;
    },
    totalBytes: async () => 0,
    toClean: async (limit) => [...rows.values()].filter(waits).slice(0, limit).map(out),
    waitingAt: async (key) => [...rows.values()].filter(waits).filter((row) => row.storageKey === key).map(out)[0] ?? null,
    claim: async (file, sizeBytes, contentVersion) => {
      files.claims += 1;
      const row = rows.get(file.id);
      if (row.version !== file.version) return false;
      rows.set(file.id, { ...row, sizeBytes, contentVersion, version: row.version + 1 });
      return true;
    },
    markCleaned: async (id, version, cleaned) => {
      if (rows.get(id).version === version) rows.set(id, { ...rows.get(id), cleaned });
    },
    markUnclean: async (id) => { rows.set(id, { ...rows.get(id), cleaned: null }); },
  };
  const warnings = [];
  const deps = { storeId: 's1', files, storage, spool, warn: (message) => warnings.push(message) };
  const service = new FileService('s1', files, storage,
    (store, key, version) => publicFileUrl({ publicBaseUrl: 'http://x' }, store, key, version), { spool });
  /** As it was stored before uploads were cleaned. */
  const old = async (name, body, mimeType) => {
    const id = files.nextId();
    const storageKey = `files/${id}-${name}`;
    await storage.put('s1', storageKey, body, mimeType);
    rows.set(id, {
      id, name, mimeType, storageKey, sizeBytes: body.length, contentVersion: versionOf(body), version: 1, status: 'ready', cleaned: null,
    });
    return rows.get(id);
  };
  const served = (line = null) => {
    const delivery = new FileDelivery(storage, null,
      async (_store, key) => [...rows.values()].filter((row) => row.storageKey === key).map(out)[0] ?? null,
      async () => 'open', line ? (store, key) => line.ask(store, key) : undefined);
    return async (key, extra = {}) => {
      const answer = await delivery.deliver({ storeId: 's1', key, query: new URLSearchParams(), ...extra });
      const body = answer.body === null || Buffer.isBuffer(answer.body) ? answer.body : Buffer.concat(await answer.body.toArray());
      return { ...answer, body };
    };
  };
  return { rows, files, deps, service, old, served, warnings };
}

test('what is uploaded, and what replaces it, is stored without the position', async () => {
  const { service } = library();
  const picture = await service.upload({ name: 'a.jpg', body: photo() });
  assert.deepEqual(await storage.get('s1', picture.storageKey), photo(''));
  assert.deepEqual([picture.sizeBytes, picture.contentVersion], [photo('').length, versionOf(photo(''))]);
  await service.replace(picture.id, photo(SECRET, 6), undefined, PUBLISHER);
  assert.deepEqual(await storage.get('s1', picture.storageKey), photo('', 6));

  const clip = await service.upload({ name: 'a.mp4', body: await spool.receive([film()], 1e6) });
  const stored = await storage.get('s1', clip.storageKey);
  assert.equal(stored.includes(SECRET), false);
  assert.equal(clip.contentVersion, versionOf(stored));
});

for (const [name, body, type] of [['p.jpg', photo(), 'image/jpeg'], ['f.mp4', film(), 'video/mp4']]) {
  test(`an older ${name} is served without it at once, by every way of asking`, async () => {
    const { old, served } = library();
    const file = await old(name, body, type);
    const get = served();
    const whole = await get(file.storageKey);
    assert.equal(whole.status, 200);
    assert.equal(whole.body.includes(SECRET), false);
    // The address the page still names is of the bytes with the position in.
    const named = await get(file.storageKey, { query: new URLSearchParams({ v: file.contentVersion }) });
    assert.doesNotMatch(named.headers['Cache-Control'], /immutable/);
    const parts = [];
    for (let at = 0; at < whole.body.length; at += 16) {
      parts.push((await get(file.storageKey, { range: `bytes=${at}-${at + 15}` })).body);
    }
    assert.deepEqual(Buffer.concat(parts), whole.body);
  });

  test(`an older ${name} that is asked for is stored clean, once, and gets a new address`, async () => {
    const { old, served, deps, files, rows } = library();
    const file = await old(name, body, type);
    const line = new CleaningLine(() => deps);
    const get = served(line);
    await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map(() => get(file.storageKey)));
    await line.idle();
    assert.equal((await storage.get('s1', file.storageKey)).includes(SECRET), false);
    const row = rows.get(file.id);
    assert.equal(row.cleaned, 1);
    assert.notEqual(row.contentVersion, file.contentVersion);
    const named = await get(file.storageKey, { query: new URLSearchParams({ v: row.contentVersion }) });
    assert.match(named.headers['Cache-Control'], /immutable/);
    await line.idle();
    assert.equal(files.claims, 1);
  });
}

test('the job does the rest, and does a clean one only once', async () => {
  const { old, deps, rows, warnings } = library();
  const dirty = await old('a.jpg', photo(), 'image/jpeg');
  const clean = await old('b.jpg', photo(''), 'image/jpeg');
  const gone = await old('c.jpg', photo(), 'image/jpeg');
  await storage.delete('s1', gone.storageKey);
  await old('d.mp4', film(), 'video/mp4');
  assert.deepEqual(await cleanStored(deps), { checked: 4, changed: 2, failed: 0, unread: 0 });
  assert.deepEqual(await storage.get('s1', dirty.storageKey), photo(''));
  assert.equal(rows.get(clean.id).contentVersion, clean.contentVersion, 'a clean picture keeps its address');
  assert.deepEqual(await cleanStored(deps), { checked: 0, changed: 0, failed: 0, unread: 0 });
  assert.deepEqual([await readdir(join(root, 'spool')), warnings], [[], []]);
});

test('an owner who replaces the picture meanwhile keeps the new one', async () => {
  const { old, deps, files, rows } = library();
  const file = await old('a.jpg', photo(), 'image/jpeg');
  const get = storage.get.bind(storage);
  const racing = Object.assign(Object.create(storage), {
    get: async (...args) => {
      const body = await get(...args);
      await storage.put('s1', file.storageKey, photo('', 9), 'image/jpeg');
      await files.change(file.id, 1, { contents: { contentVersion: 'new', sizeBytes: 1 } });
      return body;
    },
  });
  await cleanStored({ ...deps, storage: racing });
  assert.deepEqual(await storage.get('s1', file.storageKey), photo('', 9));
  assert.equal(rows.get(file.id).contentVersion, 'new');
});

test('an older picture put back after a failed replacement is cleaned again', async () => {
  const { service, files, rows, deps } = library();
  const file = await service.upload({ name: 'a.jpg', body: photo('') });
  files.raced = true;
  await assert.rejects(service.replace(file.id, photo('', 8), undefined, PUBLISHER), (error) => error.status === 409);
  assert.equal(rows.get(file.id).cleaned, null);
  assert.equal((await cleanStored(deps)).checked, 1);
});

test('storage that refuses is tried five times', async () => {
  const { old, deps, rows, served } = library();
  const file = await old('a.jpg', photo(), 'image/jpeg');
  const refusing = Object.assign(Object.create(storage), { put: async () => { throw new Error('refused'); } });
  for (let run = 0; run < 7; run += 1) await cleanStored({ ...deps, storage: refusing });
  assert.equal(rows.get(file.id).cleaned, -5);
  assert.equal((await served()(file.storageKey)).body.includes(SECRET), false, 'still never told');
});

const ODD = Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]);
const oddFilm = () => Buffer.concat([film().subarray(0, 16), ODD, film().subarray(16)]);
const oddPhoto = () => Buffer.concat([photo(), Buffer.from('BEHIND')]);
const UNREAD = [
  ['b.avif', Buffer.concat([box('ftyp', 'avif', Buffer.alloc(4)), box('meta', Buffer.alloc(4), box('iinf', 'x'))]), 'image/avif', false],
  ['odd.mp4', oddFilm(), 'video/mp4', true],
  ['odd.jpg', oddPhoto(), 'image/jpeg', true],
];

for (const [name, body, type, partly] of UNREAD) {
  test(`${name} cannot be read to the end: it stays, is sent, and is not tried for ever`, async () => {
    const { old, deps, rows, served, warnings } = library();
    const file = await old(name, body, type);
    const before = await served()(file.storageKey);
    assert.equal(before.status, 200);
    assert.deepEqual(await cleanStored(deps), { checked: 1, changed: partly ? 1 : 0, failed: 0, unread: 1 });
    assert.equal(rows.get(file.id).cleaned, 2);
    const stored = await storage.get('s1', file.storageKey);
    assert.equal(stored.includes(SECRET), false, 'the notes that can be read are gone');
    if (!partly) assert.deepEqual(stored, body);
    for (const kept of ['PICTURES', 'BEHIND', ODD]) assert.equal(stored.includes(kept), body.includes(kept));
    assert.deepEqual((await served()(file.storageKey)).body, stored);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /1 stored files .* may say where/);
    assert.equal((await cleanStored(deps)).checked, 0);
  });

  test(`${name} is taken at upload, and the person learns what is not known`, async () => {
    const { service, rows } = library();
    const received = type.startsWith('video/') ? await spool.receive([body], 1e6) : Buffer.from(body);
    const file = await service.upload({ name, body: received });
    assert.equal(file.unchecked, true);
    assert.equal(rows.get(file.id).cleaned, 2);
    if (!partly) return;
    const next = type.startsWith('video/') ? await spool.receive([film()], 1e6) : photo();
    assert.equal((await service.replace(file.id, next, undefined, PUBLISHER)).unchecked, false);
    assert.equal(rows.get(file.id).cleaned, 1);
  });
}

test('a file that storage hands over only in part does not take the place of the whole', async () => {
  for (const [name, body, type] of [['p.jpg', photo(), 'image/jpeg'], ['f.mp4', film(), 'video/mp4']]) {
    const { old, deps, rows } = library();
    const file = await old(name, body, type);
    const short = Object.assign(Object.create(storage), {
      get: async (...args) => (await storage.get(...args)).subarray(0, -20),
      read: async () => Readable.from([body.subarray(0, -20)]),
    });
    assert.equal((await cleanStored({ ...deps, storage: short })).failed, 1);
    assert.deepEqual(await storage.get('s1', file.storageKey), body);
    assert.equal(rows.get(file.id).cleaned, -1);
  }
});

test('a stop between any two steps leaves the file whole, and the next run finishes it', async () => {
  for (const [name, body, type] of [['p.jpg', photo(), 'image/jpeg'], ['odd.jpg', oddPhoto(), 'image/jpeg'], ['f.mp4', film(), 'video/mp4'], ['odd.mp4', oddFilm(), 'video/mp4']]) {
    let done;
    for (const step of ['claim', 'put', 'markCleaned']) {
      for (const when of ['before', 'after']) {
        const { old, deps, rows, files } = library();
        const file = await old(name, body, type);
        // Nothing runs any more from that moment on.
        const stop = () => new Promise(() => undefined);
        const stopped = (run) => async (...args) => {
          if (when === 'after') await run(...args);
          reached();
          return stop();
        };
        let reached;
        const there = new Promise((resolve) => { reached = resolve; });
        const halting = {
          ...deps,
          files: step === 'put' ? files : { ...files, [step]: stopped(files[step]) },
          storage: step === 'put' ? Object.assign(Object.create(storage), {
            put: stopped(storage.put.bind(storage)), putFile: stopped(storage.putFile.bind(storage)),
          }) : storage,
        };
        void cleanStored(halting);
        await there;
        const left = await storage.get('s1', file.storageKey);
        assert.ok([body.length, done?.length ?? left.length].includes(left.length));
        await cleanStored(deps);
        const stored = await storage.get('s1', file.storageKey);
        done ??= stored;
        const said = `${name}, ${when} ${step}`;
        assert.deepEqual(stored, done, said);
        assert.equal(stored.includes(SECRET), false, said);
        const row = rows.get(file.id);
        assert.deepEqual([row.cleaned, row.contentVersion, row.sizeBytes], [name.startsWith('odd') ? 2 : 1, versionOf(stored), stored.length], said);
      }
    }
  }
  for (const left of await readdir(join(root, 'spool'))) await rm(join(root, 'spool', left));
});

test('a store has its turn and no more, and a stop begins no other file', async () => {
  const { old, deps, rows } = library();
  for (let n = 0; n < 6; n += 1) await old(`${n}.jpg`, photo(), 'image/jpeg');
  assert.equal((await cleanStored(deps, { files: 2, forMs: 1e6 })).checked, 2);
  let asked = 0;
  const stopping = () => (asked += 1) > 2;
  assert.equal((await cleanStored({ ...deps, stopping })).checked, 1);
  assert.equal([...rows.values()].filter((row) => row.cleaned === 1).length, 3);
  const line = new CleaningLine(() => ({ ...deps, stopping: () => true }));
  line.ask('s1', [...rows.values()].at(-1).storageKey);
  await line.idle();
  assert.equal([...rows.values()].filter((row) => row.cleaned === 1).length, 3);
});

test('no more than four pictures that are not known to be clean are held at once', async () => {
  let held = 0;
  let most = 0;
  const slow = {
    get: async () => {
      held += 1;
      most = Math.max(most, held);
      await new Promise((resolve) => setTimeout(resolve, 2));
      held -= 1;
      return photo();
    },
  };
  const delivery = new FileDelivery(slow, null, async () => null, async () => 'open');
  const answers = await Promise.all(Array.from({ length: 30 }, (_, n) =>
    delivery.deliver({ storeId: 's1', key: `files/${n}.jpg`, query: new URLSearchParams() })));
  assert.equal(most, 4);
  assert.ok(answers.every(({ status, body }) => status === 200 && !body.includes(SECRET)));
});
