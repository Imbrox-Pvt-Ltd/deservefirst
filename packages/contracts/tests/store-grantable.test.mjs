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

/**
 * `describeNavigation` — the core rail with "may this seat open it?" attached.
 *
 * The rail model lived in `packages/ui` until B82-013, so the API could not
 * read it and `GET /platform/navigation` answered for module contributions and
 * for none of the twelve core rows. These pin the two properties that make the
 * answer useful: nothing is dropped, and the flag follows the actual grants.
 */
test('describeNavigation keeps every row and annotates rather than filtering', async () => {
  // The BUILT artefact, not the source: `navigation.ts` is the first file in
  // this package with a runtime (not type-only) intra-package import, and
  // Node's type-stripping loader will not resolve an extensionless specifier.
  // dist is also what every consumer actually loads.
  const { describeNavigation, coreNavigation } = await import('../dist/navigation.js');

  const none = describeNavigation('acme-us', new Set());
  const core = coreNavigation('acme-us');

  assert.equal(none.length, core.length, 'a section must not vanish');
  for (const [i, section] of none.entries()) {
    assert.equal(
      section.items.length,
      core[i].items.length,
      `section ${section.id} lost rows — describeNavigation must annotate, not filter`,
    );
  }
  // With no grants at all, nothing is permitted and everything is still listed.
  assert.ok(none.every((s) => s.items.every((i) => i.permitted === false)));
});

test('describeNavigation follows the grants it is handed, children included', async () => {
  const { describeNavigation } = await import('../dist/navigation.js');

  const described = describeNavigation('acme-us', new Set(['catalog.read']));
  const primary = described.find((s) => s.id === 'primary');
  const products = primary.items.find((i) => i.id === 'products');
  const content = primary.items.find((i) => i.id === 'content');

  assert.equal(products.permitted, true, 'catalog.read was granted');
  assert.equal(content.permitted, false, 'content.read was not');
  // Children carry their own answer: Products is open, but Collections needs
  // the same grant and Inventory does not.
  const collections = products.children.find((c) => c.id === 'collections');
  const inventory = products.children.find((c) => c.id === 'inventory');
  assert.equal(collections.permitted, true);
  assert.equal(inventory.permitted, false, 'inventory.read is a different grant');
});
