/**
 * Files · tests/storage-root.test.mjs
 * Where the bytes live must not depend on where the process was started.
 *
 * This is a defect that CI cannot see and a screenshot barely can. The root was
 * relative, so `pnpm --filter @deservefirst/api start` (working directory
 * `apps/api`) looked in a different place from a process started at the
 * repository root. Everything kept working except the files: the rows still
 * listed, the URLs still looked right, and every thumbnail in the media library
 * was a broken image.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { isAbsolute, resolve } from 'node:path';
import test from 'node:test';

import { storageConfigFromEnv } from '../../../../dist/modules/files/config/index.js';

test('the default root is absolute, not relative to the caller', () => {
  const config = storageConfigFromEnv({});
  assert.ok(isAbsolute(config.root), `expected an absolute path, got "${config.root}"`);
});

test('the same install resolves the same root from any working directory', () => {
  const original = process.cwd();
  try {
    /**
     * Resolved, not compared as a string.
     *
     * Comparing the configured VALUE passes even when it is relative — the
     * string `.data/files` is the same from anywhere, and it is the directory
     * it lands in that differs. That is the bug, so that is what is asserted.
     */
    process.chdir('/');
    const fromRoot = resolve(storageConfigFromEnv({}).root);
    process.chdir(original);
    const fromHere = resolve(storageConfigFromEnv({}).root);

    // The exact failure: two directories, two roots, one silently empty.
    assert.equal(fromRoot, fromHere);
  } finally {
    process.chdir(original);
  }
});

test('a relative STORAGE_ROOT is anchored, not left to chance', () => {
  const config = storageConfigFromEnv({ STORAGE_ROOT: 'uploads' });
  assert.ok(isAbsolute(config.root));
  assert.ok(config.root.endsWith('/uploads'), config.root);
});

test('an absolute STORAGE_ROOT is taken exactly as written', () => {
  // Somebody who configured a mount point meant that mount point.
  const config = storageConfigFromEnv({ STORAGE_ROOT: '/mnt/store-files' });
  assert.equal(config.root, '/mnt/store-files');
});
