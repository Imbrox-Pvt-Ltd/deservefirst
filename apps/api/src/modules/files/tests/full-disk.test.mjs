/**
 * Files · tests/full-disk.test.mjs
 * A full disk: the person reads that it is not their fault, the operator finds
 * it in the log, and nothing half-written stays.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

import { cleanStored } from '../../../../dist/modules/files/application/index.js';
import { serverFull } from '../../../../dist/modules/files/domain/index.js';
import { DiskSpool, LocalStorageProvider } from '../../../../dist/modules/files/infrastructure/index.js';

let root;
let log;
const keptError = console.error;
before(async () => { root = await mkdtemp(join(tmpdir(), 'df-full-')); });
beforeEach(() => { log = []; console.error = (...words) => log.push(words.join(' ')); });
after(async () => { console.error = keptError; await rm(root, { recursive: true, force: true }); });

const full = (code) => Object.assign(new Error(`${code}: no space left on device, write`), { code });
const refused = (error) => error.reason === 'files.error.serverFull' && error.status === 422 && !/ENOSPC|EDQUOT/.test(error.message);

for (const code of ['ENOSPC', 'EDQUOT']) {
  test(`${code} while an upload is received, and while it is stored`, async () => {
    const spool = new DiskSpool(join(root, 'spool'), 0);
    await assert.rejects(spool.receive((async function* () { yield Buffer.from('some'); throw full(code); })(), 1e6), refused);
    assert.deepEqual(await readdir(join(root, 'spool')), []);

    const storage = new LocalStorageProvider({ root: join(root, 'data'), prefix: '', publicBaseUrl: 'http://x' }, 'secret');
    await assert.rejects(storage.place('s1', 'files/a.png', async () => { throw full(code); }), refused);
    assert.equal(log.length, 2);
    assert.ok(log.every((line) => line.includes('NO ROOM ON THE DISK')), log.join('\n'));
  });
}

test('less room than is kept free for the platform is logged as well', async () => {
  const spool = new DiskSpool(join(root, 'spool'), Number.MAX_SAFE_INTEGER);
  await assert.rejects(spool.receive([Buffer.from('some')], 1e6), refused);
  assert.match(log.join(), /FREE for uploads/);
});

test('any other failure is not called a full disk', async () => {
  const spool = new DiskSpool(join(root, 'spool'), 0);
  await assert.rejects(spool.receive((async function* () { yield Buffer.from('a'); throw new Error('gone'); })(), 1e6), /gone/);
  assert.deepEqual(log, []);
});

test('a full disk does not use up the tries of a file that waits to be cleaned', async () => {
  const marked = [];
  const photo = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, 6]), Buffer.from('here'),
    Buffer.from([0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 1, 1, 0x11, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]), Buffer.alloc(64, 5), Buffer.from([0xff, 0xd9]),
  ]);
  const result = await cleanStored({
    storeId: 's1', warn: () => {},
    storage: { get: async () => photo, sizeOf: async () => photo.length, put: async () => { throw serverFull(); } },
    files: {
      toClean: async () => [{ id: 'f', mimeType: 'image/jpeg', storageKey: 'files/f-a.jpg', version: 1, tries: 4 }],
      claim: async () => true, markCleaned: async (...call) => { marked.push(call); },
    },
  });
  assert.deepEqual([result.failed, marked], [1, []]);
});
