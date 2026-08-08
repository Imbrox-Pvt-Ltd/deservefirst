/**
 * Catalogs · tests/manifest.test.mjs
 * Proves the manifest satisfies its declared capability contracts. Every module
 * ships this test — a manifest that cannot load is a module that silently does
 * nothing (§31.7).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { validateManifest } from '@deservefirst/contracts';

// Tests run against built output, so this reaches into dist/ rather than src/.
import { catalogsManifest } from '../../../../dist/modules/catalogs/catalogs.manifest.js';

test('catalogs manifest satisfies its capability contracts', () => {
  const result = validateManifest(catalogsManifest);
  assert.deepEqual(result.errors, [], result.errors.join('\n'));
});

test('the catalog belongs to the organisation, not a store', () => {
  /**
   * The whole reason this lives on the Dev Dashboard: a catalog outlives any
   * single client and can be offered to several. Store-scoping it would mean
   * one row per client for the same offer, with no way to say they are the same.
   */
  const [entity] = catalogsManifest.entities;
  assert.equal(entity.scope, 'organization');
  assert.equal(entity.toolkit.softDelete, true);
});

test('it claims the Catalogs row rather than adding a second one', () => {
  const [entry] = catalogsManifest.navigation;
  assert.equal(entry.id, 'catalogs');
  assert.equal(entry.surface, 'developer');
  assert.equal(entry.path, '/dashboard/:orgId/catalogs');
});

test('its permissions are the partner’s, not a store’s', () => {
  for (const permission of catalogsManifest.permissions) {
    assert.deepEqual([...permission.categories], ['partner'], permission.key);
  }
});

test('the generic read surface is off, deliberately', () => {
  // The generic reader resolves a STORE from the request; this entity has none.
  const [resource] = catalogsManifest.resources;
  assert.equal(resource.api.rest, false);
});
