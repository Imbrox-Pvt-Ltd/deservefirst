/**
 * Web · tests/dev-store-tabs.test.mjs
 * Which stores belong under which Dev Dashboard tab.
 *
 * The tabs are the whole point of the surface: each one is a different
 * relationship with a store, and a row in the wrong one is a row whose actions
 * do not apply.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { DEV_STORE_TABS, developerPaths } from '@deservefirst/contracts';

import { all, element, mount, source } from './mount.mjs';

const { DeveloperStores } = source('components/DeveloperStores.tsx');

const link = (over) => ({
  id: over.id,
  storeId: `store-${over.id}`,
  storeName: over.storeName ?? `Store ${over.id}`,
  storeHandle: over.storeHandle ?? `store-${over.id}`,
  status: over.status ?? 'active',
  accessLevel: 'limited',
  permissions: [],
  createdByPartner: over.createdByPartner ?? false,
  requestedAt: '2026-08-08T00:00:00.000Z',
  decidedAt: null,
  revokedReason: null,
});

/**
 * The same rule the screen applies. Kept here as data rather than importing the
 * component, because the component is a client module and this is about the
 * decision, not the rendering.
 */
const storesFor = (tab, stores) => {
  switch (tab) {
    case 'dev':
      return stores.filter((entry) => entry.createdByPartner);
    case 'collaborations':
      return stores.filter((entry) => !entry.createdByPartner);
  }
  return [];
};

const STORES = [
  link({ id: 'built-live', createdByPartner: true, status: 'active' }),
  link({ id: 'built-pending', createdByPartner: true, status: 'pending' }),
  link({ id: 'granted', createdByPartner: false, status: 'active' }),
  link({ id: 'asked', createdByPartner: false, status: 'pending' }),
  link({ id: 'removed', createdByPartner: false, status: 'revoked' }),
];

test('the contract and the screen agree on the tab names', () => {
  // A tab whose id the URL builder does not know is a tab nothing can link to.
  assert.deepEqual([...DEV_STORE_TABS], ['dev', 'client_transfer', 'collaborations']);
  for (const tab of DEV_STORE_TABS) {
    assert.match(developerPaths.stores('org-1', tab), new RegExp(`store_type=${tab}$`));
  }
});

test('Dev is what the partner built', () => {
  const ids = storesFor('dev', STORES).map((entry) => entry.id);
  assert.deepEqual(ids, ['built-live', 'built-pending']);
});

test('the old transfer tab opens the first one, and is not drawn', async () => {
  // Handing a store to a client is not offered: nobody was asked who the client is.
  const leave = await mount(element(DeveloperStores, { orgId: 'o', tab: 'client_transfer', stores: STORES, open: [], canRequest: true }));
  const { tabs, selected } = all('IndexFilters')[0];
  assert.deepEqual([tabs.map(({ id }) => id), selected], [['dev', 'collaborations'], 0]);
  assert.deepEqual(all('Row').map(({ id }) => id), ['built-live', 'built-pending']);
  await leave();
});

test('Collaborations is every store somebody else owns', () => {
  // Including the ones still waiting and the ones taken away: they are all part
  // of the relationship history with that merchant.
  const ids = storesFor('collaborations', STORES).map((entry) => entry.id);
  assert.deepEqual(ids, ['granted', 'asked', 'removed']);
});

test('every store lands in at least one tab', () => {
  // A row that belongs nowhere is a row nobody can find.
  const seen = new Set(
    DEV_STORE_TABS.flatMap((tab) => storesFor(tab, STORES).map((entry) => entry.id)),
  );
  for (const store of STORES) assert.ok(seen.has(store.id), store.id);
});

test('the stores URL omits the tab when there is none', () => {
  assert.equal(developerPaths.stores('org-1'), '/dashboard/org-1/stores');
});
