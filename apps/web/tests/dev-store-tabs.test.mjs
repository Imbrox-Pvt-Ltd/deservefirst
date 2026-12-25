/**
 * Web · tests/dev-store-tabs.test.mjs
 * The Dev Dashboard's stores: one table, whatever the relationship, and the
 * addresses of the tabs there used to be.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { DEV_STORE_TABS, developerPaths } from '@deservefirst/contracts';

import { act, all, api, element, mount, source } from './mount.mjs';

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

test('every store stands in the one table, with what it is beside it', async () => {
  const leave = await mount(element(DeveloperStores, { orgId: 'o', stores: STORES, open: [], canRequest: true }));
  assert.deepEqual(all('Row').map(({ id }) => id), STORES.map(({ id }) => id));
  const kinds = all('Text', ({ children }) => /^partnerStores\.type\./.test(children)).map(({ children }) => children.split('.').at(-1));
  assert.deepEqual(kinds, ['dev', 'dev', 'client', 'client', 'client']);
  await leave();
});

test('a store is found by its name or its address, and nothing found is said', async () => {
  const leave = await mount(element(DeveloperStores, { orgId: 'o', stores: STORES, open: [], canRequest: true }));
  const search = () => all('TextField', ({ type }) => type === 'search')[0];
  await act(() => search().onChange('GRANTED '));
  assert.deepEqual(all('Row').map(({ id }) => id), ['granted']);
  await act(() => search().onChange('nowhere'));
  assert.equal(all('Row').length, 0);
  assert.equal(all('EmptyState')[0].heading, 'developer.search.none');
  await leave();
});

test('an address that names an old tab still opens the list', async () => {
  const { default: Stores } = source('app/dashboard/[orgId]/stores/page.tsx');
  api(({ path }) => (path === '/partners/o/stores' ? STORES : path === '/auth/session'
    ? { userId: 'u', storeId: null, permissions: [], stores: [] } : path === '/partners' ? [{ id: 'o', name: 'O', permissions: ['partner.read'] }] : []));
  const page = await Stores({
    params: Promise.resolve({ orgId: 'o' }),
    searchParams: Promise.resolve({ store_type: 'client_transfer' }),
  });
  assert.equal(page.props.screen.type, DeveloperStores);
  assert.equal(page.props.screen.props.stores.length, STORES.length);
});

test('the stores URL omits the tab when there is none', () => {
  assert.equal(developerPaths.stores('org-1'), '/dashboard/org-1/stores');
});
