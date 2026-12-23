/**
 * Files · tests/object-path.test.mjs
 * No address reaches a file outside the store it names.
 *
 * Written against the real disk, because the defect this guards was invisible
 * to a check on the text: the key was contained correctly inside a directory
 * the attacker had chosen.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { LocalStorageProvider } from '../../../../dist/modules/files/infrastructure/local-storage.provider.js';

async function withStore(run) {
  const base = await mkdtemp(join(tmpdir(), 'df-files-'));
  try {
    await mkdir(join(base, 'a/root'), { recursive: true });
    await writeFile(join(base, 'secret.txt'), 'SECRET');
    await writeFile(join(base, 'a/secret.txt'), 'SECRET');
    const provider = new LocalStorageProvider({
      provider: 'local', root: join(base, 'a/root'), prefix: '', publicBaseUrl: 'http://x',
      bucket: null, region: null, endpoint: null,
    });
    await run(provider);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}

test('a store id cannot move the directory its key is checked against', () =>
  withStore(async (provider) => {
    for (const storeId of ['..', '../..', '.', '', 'a/../..', '..\\..', 'store\0', '/etc']) {
      await assert.rejects(provider.get(storeId, 'secret.txt'), /not allowed/, JSON.stringify(storeId));
    }
  }));

test('a key cannot climb, and one store cannot name another through it', () =>
  withStore(async (provider) => {
    await provider.put('store-b', 'files/x.txt', Buffer.from('B'), 'text/plain');
    for (const key of ['../store-b/files/x.txt', '../../secret.txt', '/etc/hosts', 'files//x', '', 'files/\0']) {
      await assert.rejects(provider.get('store-a', key), /not allowed/, JSON.stringify(key));
      await assert.rejects(provider.delete('store-a', key), /not allowed/);
      await assert.rejects(provider.put('store-a', key, Buffer.from('x'), 'text/plain'), /not allowed/);
    }
    assert.equal(await provider.get('store-a', 'files/x.txt'), null);
    assert.equal(String(await provider.get('store-b', 'files/x.txt')), 'B');
  }));

test('a directory is absent, not a server error', () =>
  withStore(async (provider) => {
    await provider.put('store-b', 'files/x.txt', Buffer.from('B'), 'text/plain');
    assert.equal(await provider.get('store-b', 'files'), null);
  }));
