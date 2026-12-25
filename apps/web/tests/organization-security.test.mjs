/**
 * Web · tests/organization-security.test.mjs
 * The security pages of an organization, and what somebody it does not let in
 * sees instead of a store.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { SecurityPages } = source('components/security/SecurityPages.tsx');
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; navigations.length = 0; asked.length = 0; });
const show = async (screen) => { leave = await mount(element(UnsavedGuardProvider, null, screen)); await settle(); };
/** The row's button. The kit is not drawn here, so it is read where it was given. */
const rule = () => one('SettingsRow').end?.props;
const button = (words) => one('Button', ({ children }) => children === words);

const places = { organizationId: 'o', security: '/s', policies: '/n' };
const page = (view) => element(SecurityPages, { view, places, onGo: () => {} });
const network = { policies: [], address: '203.0.113.7', addressesKnown: true };

test('a refused policy keeps what was typed, and says it beside the field', async () => {
  api(({ method }) => {
    if (method === 'POST') throw refuse(422, { reason: 'network.error.shutsYouOut', params: { address: '203.0.113.7' }, pointer: 'addresses' });
    return {};
  });
  await show(page({ page: 'policy', network, policy: null }));
  const field = (label) => one('TextField', (props) => props.label === label);
  await act(() => field('network.name').onChange('Office'));
  await act(() => field('network.addresses').onChange('198.51.100.1, 198.51.100.2'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  await settle();
  const sent = asked.find(({ method }) => method === 'POST');
  assert.ok(sent.path.startsWith('/auth/organization/network-policies'), sent.path);
  assert.deepEqual(sent.body.addresses, ['198.51.100.1', '198.51.100.2']);
  assert.equal(field('network.addresses').value, '198.51.100.1, 198.51.100.2');
  assert.ok(field('network.addresses').error?.includes('network.error.shutsYouOut'), String(field('network.addresses').error));
  assert.equal(navigations.length, 0);
  await act(() => button('network.yours.add').onClick());
  assert.ok(field('network.addresses').value.split('\n').includes('203.0.113.7'));
});

test('requiring a second step is asked first, and not offered to somebody without one', async () => {
  const security = { requireSecureSignIn: false, people: 3, withSecondStep: 1, you: 'on', canManage: true };
  await show(page({ page: 'security', security }));
  assert.equal(rule().disabled, true);
  await leave();
  api(() => ({}));
  await show(page({ page: 'security', security: { ...security, you: 'proved' } }));
  await act(() => rule().onClick());
  assert.equal(asked.length, 0, 'asked first');
  await act(() => one('Modal', ({ open }) => open).primaryAction.onAction());
  await settle();
  assert.deepEqual(asked.find(({ method }) => method === 'PATCH')?.body, { requireSecureSignIn: true });
  await leave();
  await show(page({ page: 'security', security: { ...security, canManage: false } }));
  assert.equal(rule(), undefined, 'to read, for somebody who may not change it');
});

test('a person the organization does not let in sees why, and the page never runs', async () => {
  const refused = { storeId: 's1', reason: 'access.denied.networkAddress', params: { address: '192.0.2.1' } };
  const session = { userId: 'u', storeId: null, locale: 'en', permissions: [], stores: [{ id: 's1', handle: 'shop', name: 'Shop' }], refused };
  api(({ path }) => (path === '/auth/session' ? session : {}));
  const { adminScreen } = source('lib/admin-screen.tsx');
  let ran = 0;
  for (const [address, params] of [
    ['/store/:handle', { handle: 'shop' }],
    ['/organization/:orgId/settings/organization-details', { orgId: 'o' }],
  ]) {
    const drawn = await adminScreen(address, () => { ran += 1; return null; })({ params: Promise.resolve(params) });
    assert.deepEqual([drawn.props.name, drawn.props.refused], ['Shop', refused], address);
  }
  assert.equal(ran, 0);
  // Where a second step is set up: their own page.
  await adminScreen('/account/security', () => { ran += 1; return null; })({ params: Promise.resolve({}) });
  assert.equal(ran, 1);
});

test('in the settings, network policies lead back nowhere and the security page to the users', async () => {
  const { StoreSettings } = source('components/StoreSettings.tsx');
  const security = { requireSecureSignIn: false, people: 1, withSecondStep: 0, you: 'off', canManage: true };
  const parentOf = async (section, view) => {
    api(() => null);
    await show(element(StoreSettings, {
      handle: 'shop', storeName: 'Shop', organizationName: 'O', storeCount: 1, section, contributed: [], effective: [],
      subscriptions: [], deliveries: [], eventTypes: [], partnerAccess: [], installedApps: [], charges: [], policies: [], staff: [],
      staffOverview: null, viewerId: 'u', locale: 'en', storeId: 's1', locations: [], countries: [], domains: [], hiddenSections: [],
      profile: null, shippingRates: null, paymentMethods: null, canManageSettings: true, security: { view, places },
    }));
    const { parent } = one('SettingsScreen');
    await leave();
    leave = async () => {};
    return parent?.href;
  };
  assert.equal(await parentOf('network-policies', { page: 'policies', network }), undefined);
  assert.equal(await parentOf('network-policies', { page: 'policy', network, policy: null }), places.policies);
  assert.match(await parentOf('organization-account', { page: 'security', security }), /organization-account$/);
});
