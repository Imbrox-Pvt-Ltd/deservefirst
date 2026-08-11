/**
 * Core · tests/core-hooks.test.mjs
 * The platform's own `admin.menu` handler, and the catalogue it may not grow.
 *
 * **B-HOOK-001 / §4.11.** The engine had to be proved on a production list
 * rather than in a unit test — an uncalled HookManager is R10 debt (§4.11.5),
 * the same lesson as B40-005. This covers the handler that does it.
 *
 * The bug behind it is real and is recorded in the store shell: partner
 * entries reached a merchant's rail, so Sales and Themes rendered in a shop's
 * admin pointing at `/partners/:partnerId/…` with the placeholder never
 * substituted. Three shells each carried a copy of the rule; a fourth consumer
 * would have started from the broken default.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CORE_HOOK_KEYS,
  HookManager,
  registerCoreHooks,
  wouldOpenCoreVocabulary,
} from '../../../dist/core/hooks/index.js';

const ENTRIES = [
  { moduleId: 'catalog', id: 'products', label: 'Products' },
  { moduleId: 'storefront', id: 'online-store', label: 'Online Store', surface: 'store' },
  { moduleId: 'partners', id: 'sales', label: 'Sales', surface: 'partner' },
  { moduleId: 'apps', id: 'apps', label: 'Apps', surface: 'developer' },
];

const composed = () => {
  const hooks = new HookManager({ isPlatformModule: () => true });
  for (const declaration of CORE_HOOK_KEYS) hooks.declare(declaration);
  registerCoreHooks(hooks);
  return hooks;
};

test('a shell gets its own rail and nobody else’s', async () => {
  const hooks = composed();

  const store = await hooks.applyFilters('admin.menu', ENTRIES, { data: { shell: 'store' } });
  const partner = await hooks.applyFilters('admin.menu', ENTRIES, { data: { shell: 'partner' } });

  assert.deepEqual(
    store.map((entry) => entry.id),
    ['products', 'online-store'],
    'an entry with no surface belongs to the merchant — every declaration written before surfaces existed meant this one',
  );
  assert.deepEqual(
    partner.map((entry) => entry.id),
    ['sales'],
  );
});

test('a caller that does not name a shell still gets everything', async () => {
  /**
   * The compatibility half. `/platform/navigation` answered with every entry
   * before this existed, and silently narrowing to `store` would have emptied
   * the partner and developer rails the moment it shipped.
   */
  const hooks = composed();
  assert.equal((await hooks.applyFilters('admin.menu', ENTRIES, {})).length, 4);
  assert.equal((await hooks.applyFilters('admin.menu', ENTRIES)).length, 4);
});

test('core registers as a module like any other, at a tier the registry checks', () => {
  /**
   * No privileged path. If core could register without passing the tier check,
   * the check would be advisory — and the first module to want an exception
   * would point at core having one.
   */
  const hooks = new HookManager({ isPlatformModule: () => false });
  for (const declaration of CORE_HOOK_KEYS) hooks.declare(declaration);

  assert.throws(() => registerCoreHooks(hooks), /not a first-party module/);
});

test('the catalogue documents every key it ships', () => {
  for (const declaration of CORE_HOOK_KEYS) {
    assert.ok(declaration.description.length > 20, `${declaration.key} needs a real description`);
    assert.ok(['action', 'filter'].includes(declaration.kind));
  }
});

test('no shipped key would open a core vocabulary, and the guard can tell', () => {
  /**
   * **§4.11.3 / R33.** Inventing or removing a core payment, fulfilment,
   * request or publish status through `applyFilters('order.statuses', …)` is
   * the mistake the reference content platform made: it breaks reports, transitions, i18n, facets and
   * every installed app, because the set is what they all agree on.
   *
   * The merchant pain behind the request is real, and DeserveFirst answers it
   * with a store-configured workflow vocabulary shown ALONGSIDE the core status
   * — its own product — not with a filter any module can push into the enum.
   */
  for (const declaration of CORE_HOOK_KEYS) {
    assert.equal(wouldOpenCoreVocabulary(declaration.key), false, declaration.key);
  }

  assert.equal(wouldOpenCoreVocabulary('order.statuses'), true);
  assert.equal(wouldOpenCoreVocabulary('request.status'), true);
  assert.equal(wouldOpenCoreVocabulary('payment.methods'), true);

  /**
   * Presentation over a KNOWN set is the intended escape hatch and is allowed:
   * relabel a status, colour its badge, hide it for a role. The line is at
   * inventing or removing codes, not at how they are displayed.
   */
  assert.equal(wouldOpenCoreVocabulary('order.status.presentation.badge'), false);
});
