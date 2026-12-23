/**
 * Distribution · tests/store-add-app.test.mjs
 * Distribution must not put a store-admin Add app on the merchant rail (**B82-006**).
 *
 * This module is what a partner SELLS. Listing an app for merchants to find
 * is not the same thing as a merchant installing one, and this install has
 * no app store a rail row could open. A contribution into the store Apps
 * section, or a path of `/`, would be a dead affordance on a surface this
 * module does not own (R5).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

// Tests run against built output, so this reaches into dist/ rather than src/.
import { distributionManifest } from '../../../../dist/modules/distribution/distribution.manifest.js';

test('distribution navigation stays on the partner surface', () => {
  assert.ok(distributionManifest.navigation.length > 0, 'the module still contributes its own rail');
  for (const item of distributionManifest.navigation) {
    assert.equal(item.surface, 'partner', `${item.id} is not marked partner-surface`);
    assert.notEqual(item.path, '/', `${item.id} navigates to the store picker`);
    assert.notEqual(item.section, 'apps', `${item.id} contributes into the store Apps section`);
    assert.ok(
      !/add.?app/i.test(item.id) && !/add.?app/i.test(item.label),
      `${item.id} is an Add app row`,
    );
  }
});

test('distribution routes declare no merchant install destination', () => {
  for (const route of distributionManifest.routes) {
    assert.ok(
      !route.path.includes('/store/'),
      `${route.path} is a store-admin path declared by the distribution module`,
    );
    assert.notEqual(route.path, '/', 'a declared route is the store picker');
    assert.ok(
      !/\/(apps\/new|apps\/install|marketplace|app-store)(\/|$)/.test(route.path),
      `${route.path} invents an install route this module does not serve`,
    );
  }
});
