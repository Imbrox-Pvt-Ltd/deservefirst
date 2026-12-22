/**
 * Contracts · tests/store-grantable.test.mjs
 * Which permissions a STORE's roles may hold — the question `isStoreGrantable`
 * answers, and the one nothing was asking.
 *
 * `roles.ts` keeps `organization` and `store` apart deliberately: an
 * organisation role governs the business, a store role governs one shop. The
 * helper read only `partner` and `platform` as foreign, so `organization`
 * counted as a store category. That lay harmless while the organisation-scoped
 * permissions were undeclared — and the moment B82-008 declared them, eighteen
 * permissions entered every store's full-access pool, including `stores.close`,
 * `stores.transfer` and all three `organization.*` management keys.
 *
 * Nothing failed. `composition-root` builds a store's full-access pool from
 * exactly this filter, in three places, and the whole suite stayed green while
 * the pool grew by eighteen — which is why these assertions exist and why they
 * name the keys rather than counting them.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { isStoreGrantable } from '../src/module-manifest.ts';

const decl = (key, categories) => ({
  key,
  label: key,
  description: key,
  categories,
});

test('a store role may hold a store permission', () => {
  assert.equal(isStoreGrantable(decl('catalog.write', ['store'])), true);
});

test('a store role may not hold an organisation permission', () => {
  for (const key of [
    'stores.close',
    'stores.transfer',
    'organization.manage',
    'organization.roles.manage',
    'organization.security.manage',
  ]) {
    assert.equal(
      isStoreGrantable(decl(key, ['organization'])),
      false,
      `${key} is organisation-scoped and must stay out of a store's grant pool`,
    );
  }
});

test('a permission that is genuinely both says so, and still passes', () => {
  // This is the escape hatch, and it is explicit rather than inferred: a
  // permission held by both an organisation role and a store role carries both
  // categories. Nothing has to guess from the key.
  assert.equal(isStoreGrantable(decl('finance.read', ['organization', 'store'])), true);
});

test('partner and platform stay foreign, as they already were', () => {
  assert.equal(isStoreGrantable(decl('partner.read', ['partner'])), false);
  assert.equal(isStoreGrantable(decl('platform.modules.manage', ['platform'])), false);
  // A partner permission not NAMED after the partner — the case the helper was
  // written for, since a key-prefix test would have handed this to every store.
  assert.equal(isStoreGrantable(decl('referrals.read', ['partner'])), false);
});

test('point-of-sale is a tenant category and is grantable', () => {
  // Eleven `pos.*` permissions are declared in the auth catalogue and owned by
  // no module yet. When a POS module declares them they must reach a store.
  assert.equal(isStoreGrantable(decl('pos.sell', ['point-of-sale'])), true);
});
