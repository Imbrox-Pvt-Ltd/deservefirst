/**
 * Files · tests/manifest.test.mjs
 * Proves the manifest satisfies its declared capability contracts. Every module
 * ships this test — a manifest that cannot load is a module that silently does
 * nothing (§31.7).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { validateManifest } from '@deservefirst/contracts';

// Tests run against built output, so this reaches into dist/ rather than src/.
import { filesManifest } from '../../../../dist/modules/files/files.manifest.js';

test('files manifest satisfies its capability contracts', () => {
  const result = validateManifest(filesManifest);
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
});

test('the module claims the placeholder the core rail already draws', () => {
  /**
   * `parentId: 'content'` and `id: 'files'` together are what turn the "not in
   * this install" row under Content into a real destination when this module is
   * enabled — rather than adding a second Files beside it (§31.2 merge by id).
   */
  const [entry] = filesManifest.navigation;
  assert.equal(entry.id, 'files');
  assert.equal(entry.parentId, 'content');
  assert.equal(entry.path, '/store/:handle/content/files');
});

test('the generic read surface is off, deliberately', () => {
  /**
   * A file row without its URL is unusable, and the URL is not a column — it is
   * built by whichever storage provider is configured. So this module answers
   * for its own reads. If someone turns REST back on, two handlers claim one
   * path and the server refuses to boot; this says why before that happens.
   */
  const [resource] = filesManifest.resources;
  assert.equal(resource.api.rest, false);
  assert.equal(resource.permissions.read, 'files.read');
});

test('files permissions belong to a store, not a partner', () => {
  // They govern a merchant's own media, so a store's roles must be able to hold
  // them — `isStoreGrantable` reads exactly this.
  for (const permission of filesManifest.permissions) {
    assert.deepEqual([...permission.categories], ['store'], permission.key);
  }
});

test('the table keeps deleted rows', () => {
  /**
   * Soft delete is the product decision, not a default: the row is what lets
   * the library still explain a missing image after the bytes are gone.
   */
  const [entity] = filesManifest.entities;
  assert.equal(entity.tableName, 'files');
  assert.equal(entity.toolkit.softDelete, true);
});
