/**
 * Web · tests/record-pages.test.mjs
 * A person, a domain, a policy and a file each have a page at an address of
 * their own: the list leads there, and one that is gone leads back to its list.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; navigations.length = 0; });
const show = async (screen) => { leave = await mount(element(UnsavedGuardProvider, null, screen)); await settle(); };
const rows = () => all('SettingsRow').filter(({ href }) => href).map(({ href }) => href);
const button = (words) => one('Button', ({ children }) => children === words);

const person = (userId, more = {}) => ({
  userId, email: `${userId}@shop.test`, name: null, organizationRoles: [], canChange: true,
  stores: [{ id: 's1', name: 'Shop', roles: [{ name: 'Writer', preset: null, system: false }], canChange: true }], ...more,
});
const role = { id: 'r', name: 'Writer', preset: null, system: false, wholeOrganization: false, storeIds: ['s1'] };
const overview = { people: [person('ann'), person('me')], invitations: [], roles: [role], stores: [{ id: 's1', name: 'Shop' }] };
const staff = (props) => element(source('components/StaffSettings.tsx').StaffSettings, { handle: 'shop', staff: [], overview, viewerId: 'me', storeId: 's1', ...props });

test('people: the list leads to each, and only a manager’s list does', async () => {
  await show(staff());
  assert.deepEqual(rows(), ['ann', 'me'].map((id) => `/store/shop/settings/organization-account/${id}`));
  assert.equal(all('Button').length, 0, 'what is done to somebody is done on their page');
  await leave();
  await show(staff({ overview: null, staff: [{ userId: 'ann', email: 'ann@shop.test', name: null, status: 'active', roleLabels: [], joinedAt: null }] }));
  assert.deepEqual(rows(), []);
});

test('a person’s page changes them, and its menu acts only once it was asked', async () => {
  api(() => ({ changed: true }));
  await show(staff({ personId: 'ann' }));
  assert.equal(all('SettingsCard', ({ actions }) => actions?.props.children === 'staff.change').length, 1);
  await leave();

  const { PersonActions } = source('components/staff/PersonActions.tsx');
  const person = overview.people.find(({ userId }) => userId === 'ann');
  await show(element(PersonActions, { person, listHref: '/store/shop/settings/organization-account' }));
  const choose = (content) => act(() => one('Menu').items.find((item) => item.content === content).onAction());
  for (const [content, path] of [['staff.signOut', 'end-sessions'], ['staff.password', 'password-letter']]) {
    asked.length = 0;
    await choose(content);
    assert.equal(asked.length, 0, 'asked first');
    await act(() => one('Modal', ({ open }) => open).primaryAction.onAction());
    await settle();
    assert.ok(asked.some((call) => call.path === `/auth/organization/members/ann/${path}`), JSON.stringify(asked));
    assert.equal(all('Modal', ({ open }) => open).length, 0);
  }
  asked.length = 0;
  await choose('organization.users.remove');
  assert.equal(asked.length, 0, 'asked first');
  await act(() => one('Modal', ({ open }) => open).primaryAction.onAction());
  await settle();
  assert.ok(asked.some(({ path }) => path === '/auth/organization/members/ann/remove'), JSON.stringify(asked));
  assert.ok(navigations.some((to) => JSON.stringify(to).includes('/store/shop/settings/organization-account')), JSON.stringify(navigations));
});

test('nobody changes or removes themselves', async () => {
  await show(staff({ personId: 'me' }));
  assert.equal(all('Button').length, 0);
  const roles = one('SettingsCard', ({ title }) => title === 'organization.roles.title');
  assert.deepEqual([roles.description, roles.actions], ['staff.person.own', undefined]);
});

const RECORD = { type: 'TXT', name: 'n', value: 'v' };
const domain = (id, more) => ({ id, host: `${id}.test`, role: 'alias', status: 'verified', verifiedAt: null, records: { ownership: RECORD, connectivity: null }, ...more });

test('a domain’s page says where it leads, and offers to make it primary only when it works', async () => {
  const { DomainSettings } = source('components/DomainSettings.tsx');
  const [main, other, waiting] = [domain('a', { role: 'primary' }), domain('b'), domain('c', { status: 'pending' })];
  const draw = (domains, open) => show(element(DomainSettings, { handle: 'shop', domains, open, platformHost: 'shop.test' }));
  await draw([other, main]);
  assert.deepEqual(rows(), ['a', 'b'].map((id) => `/store/shop/settings/domains/${id}`));
  for (const [domains, open, type, offered] of [
    [[main, other], main, 'domains.type.primary', false],
    [[main, other], other, 'domains.type.other', true],
    [[other], other, 'domains.type.alone', true],
    [[waiting], waiting, 'domains.type.alone', false],
  ]) {
    await leave();
    await draw(domains, open);
    assert.equal(one('SettingsRow', ({ name }) => name === 'domains.type').line, type);
    const actions = all('SettingsCard')[0].actions;
    assert.equal(Boolean(actions), offered, `${open.id} ${type}`);
  }
});

test('the policies lead to a page each, named as the reference names them', async () => {
  const { PolicySettings } = source('components/PolicySettings.tsx');
  const policies = ['refund-policy', 'terms-of-service'].map((handle) => ({ id: handle, policyType: handle, title: handle, handle, body: '', published: false, purpose: '', version: 0 }));
  await show(element(PolicySettings, { handle: 'shop', policies, canManage: true }));
  assert.deepEqual(rows(), ['refund', 'terms-of-service'].map((name) => `/store/shop/settings/legal/${name}`));
});

test('a record that is not there leads to its list, and a page nobody has is not found', async () => {
  const session = { userId: 'u', storeId: 's1', locale: 'en', permissions: ['store.read', 'store.settings.read', 'organization.users.read', 'store.domains.manage', 'content.manage'], stores: [{ id: 's1', handle: 'shop', name: 'Shop', status: 'active' }] };
  api(({ path }) => {
    if (path === '/auth/session') return session;
    if (path === '/auth/store-profile') throw refuse(403);
    if (path === '/auth/organization') return { id: 'o' };
    if (path === '/auth/organization/users') return overview;
    if (path === '/auth/organization/roles') return { roles: [], grantable: [], holding: [] };
    if (path === '/platform/module-access') return ['content', 'storefront'].map((id) => ({ id, available: true, routes: [] }));
    if (path === '/storefront/domains') return { domains: [], setUp: true };
    return [];
  });
  const Page = source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
  const go = (...section) => Page({ params: Promise.resolve({ handle: 'shop', section }) }).then(() => 'opened', (error) => error.redirectTo ?? error.message);
  assert.equal(await go('organization-account', 'ann'), 'opened');
  assert.equal(await go('organization-account', 'gone'), '/store/shop/settings/organization-account');
  assert.equal(await go('domains', 'gone'), '/store/shop/settings/domains');
  assert.equal(await go('legal', 'gone'), '/store/shop/settings/legal');
  // Nobody's name, and closed to somebody without the right to it.
  assert.equal(await go('organization-account', 'security'), 'opened');
  assert.equal(await go('organization-account', 'security', 'nothing'), 'notFound');
  assert.equal(await go('network-policies'), '/store/shop/settings/general');
  assert.equal(await go('domains', 'a', 'b'), 'notFound');
});

test('a file has the window to itself, saves there, and leads back to the list as it was', async () => {
  const { FileScreen } = source('components/FileScreen.tsx');
  const { hasWholeWindow } = source('components/theme-editor/EditorFrame.tsx');
  assert.equal(hasWholeWindow('/store/shop/content/files/f1/edit'), true);
  assert.equal(hasWholeWindow('/store/shop/content/files'), false);
  let name = 'a.jpg';
  api(({ method, path, body }) => {
    if (!path.startsWith('/files/files/f1')) return { storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions: ['files.write'] };
    if (method !== 'GET') name = body.name;
    return { id: 'f1', name, alt: '', mimeType: 'image/jpeg', sizeBytes: 9, storageKey: 'files/f1-a.jpg', width: 1, height: 1, status: 'ready',
      createdAt: '2026-01-01T00:00:00Z', version: 1, contentVersion: 'x', unchecked: false, focalPoint: null, url: 'http://x/f1-a.jpg', usedIn: [], locked: false };
  });
  const back = '/store/shop/content/files?folder=f&page=2';
  await show(element(FileScreen, { handle: 'shop', id: 'f1', back, locale: 'en', canManage: true,
    limits: { maxBytes: 1e6, maxVideoBytes: 1e6, types: [], resizesImages: true, usedBytes: 0, quotaBytes: null } }));
  assert.equal(all('Modal', ({ open }) => open).length, 0);
  assert.equal(button('files.save').disabled, true);
  await act(() => one('TextField', ({ label }) => label === 'files.name').onChange('b.jpg'));
  await act(() => button('files.save').onClick());
  await settle();
  assert.equal(name, 'b.jpg');
  await act(() => one('Button', ({ accessibilityLabel }) => accessibilityLabel === 'files.exit').onClick());
  assert.ok(navigations.some((to) => JSON.stringify(to).includes(back)), JSON.stringify(navigations));
});
