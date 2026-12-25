/**
 * Web · tests/general-pages.test.mjs
 * The pages inside General and Organization: what they send, what they keep
 * after a refusal, and where each leads.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { SettingsPageBody, settingsPageHead } = source('components/settings-pages/index.tsx');
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; navigations.length = 0; asked.length = 0; });
const show = async (screen) => { leave = await mount(element(UnsavedGuardProvider, null, screen)); await settle(); };
const body = (page, more) => element(SettingsPageBody, { handle: 'shop', page, canManage: true, onGo: (to) => navigations.push(to), ...more });
const field = (label) => one('TextField', (props) => props.label === label);
const bar = () => one('ContextualSaveBar');
const writes = () => asked.filter(({ method }) => method && method !== 'GET');

const brand = {
  images: { logo: 'f1', squareLogo: 'gone', coverImage: null }, colors: { primary: '#111111', primaryText: null, secondary: null, secondaryText: null },
  slogan: 'Old', shortDescription: null, socialLinks: {}, pictures: { logo: { id: 'f1', url: 'http://x/l.png', alt: '' } },
};
const branding = { kind: 'branding', brand, mayChooseFiles: true };

test('the brand sends only what was changed, and a refusal keeps it beside its field', async () => {
  let refusing = true;
  api(({ method, body: sent }) => {
    if (method === 'GET') return {};
    if (refusing) throw refuse(422, { code: 'validation_failed', pointer: 'colors.primary', reason: 'brand.error.color' });
    return { ...brand, slogan: sent.slogan, colors: { ...brand.colors, ...sent.colors } };
  });
  await show(body(branding));
  await act(() => field('settings.brand.slogan').onChange('New'));
  await act(() => field('settings.brand.color.primary').onChange('#22'));
  await act(() => bar().saveAction.onAction());
  await settle();
  assert.deepEqual(writes().at(-1).body, { colors: { primary: '#22' }, slogan: 'New' });
  assert.equal(field('settings.brand.slogan').value, 'New');
  assert.equal(field('settings.brand.color.primary').error, 'brand.error.color');

  refusing = false;
  await act(() => field('settings.brand.color.primary').onChange('#222222'));
  await act(() => bar().saveAction.onAction());
  await settle();
  assert.equal(field('settings.brand.color.primary').error, undefined);
  assert.equal(all('ContextualSaveBar', ({ open, visible }) => open ?? visible ?? true).length, 0);
});

test('without the right to change them the settings are shown and cannot be typed in', async () => {
  await show(body(branding, { canManage: false }));
  assert.ok(all('TextField').every(({ disabled }) => disabled));
  assert.ok(all('Button').every(({ disabled }) => disabled));
});

const entry = (id, resource, more) => ({
  id, at: '2026-01-02T03:04:05.000Z', actor: 'Ann', actorType: 'staff', action: 'updated',
  resource: { kind: 'Page', id, title: `Page ${id}`, exists: true, ...resource }, changed: ['title'], ...more,
});
const audit = (more = {}) => ({
  kind: 'audit', only: null, exportFailed: false,
  log: { entries: [entry('a'), entry('b', { exists: false }), entry('c', { kind: 'Policy' }, { actor: null, actorType: 'system', changed: [] })], kinds: ['Store', 'Page'], newer: null, older: 'older+1' }, ...more,
});

test('the log links to what is still there, pages by the address, and exports what is shown', async () => {
  await show(body(audit({ only: 'Page' })));
  assert.deepEqual(all('Link').map(({ url }) => url).filter((url) => url.includes('/pages/')), ['/store/shop/pages/a']);
  const pages = one('Pagination');
  assert.deepEqual([pages.hasPrevious, pages.hasNext], [false, true]);
  await act(() => pages.onNext());
  assert.deepEqual(navigations.at(-1), '/store/shop/settings/general/audit?kind=Page&after=older%2B1');
  assert.ok(settingsPageHead((key) => key, 'shop', audit({ only: 'Page' })).actions);
  assert.equal(settingsPageHead((key) => key, 'shop', audit({ log: { entries: [], kinds: [], newer: null, older: null } })).actions, undefined);
});

const company = { id: 'e1', name: 'Trading', countryCode: 'US', companyType: null, hasTaxRegistrationId: true, archivedAt: null };
const business = (more = {}) => ({
  kind: 'business', organizationId: 'o', entity: company, stores: [], mayChange: true,
  countries: [{ value: 'US', label: 'United States' }, { value: 'FR', label: 'France' }], ...more,
});

test('a company sends what changed; the number on file is kept, replaced or taken away', async () => {
  api(({ method, body: sent }) => (method === 'GET' ? {} : { id: 'o', name: 'O', stores: [], entities: [{ ...company, ...sent }] }));
  await show(body(business()));
  await act(() => one('Select', ({ label }) => label === 'organization.entities.country').onChange('FR'));
  await act(() => bar().saveAction.onAction());
  await settle();
  assert.deepEqual([writes().at(-1).path, writes().at(-1).body], ['/auth/organization/entities/e1', { countryCode: 'FR' }]);
  await act(() => one('Button', ({ children }) => children === 'settings.business.tax.remove').onClick());
  await act(() => bar().saveAction.onAction());
  await settle();
  assert.deepEqual(writes().at(-1).body, { taxRegistrationId: null });
});

test('a company a store trades as is not archived', async () => {
  const head = (page) => settingsPageHead((key) => key, 'shop', page);
  await show(head(business({ stores: [{ id: 's', name: 'Shop', handle: 'shop', businessEntityId: 'e1' }] })).actions);
  assert.equal(one('Button').disabled, true);
  assert.deepEqual(one('Menu').items.map(({ url }) => url), ['/enter/shop']);
  await leave();
  await show(head(business({ mayChange: false })).actions);
  assert.equal(all('Button').length, 0);
  assert.deepEqual(head(business()).parent.href, '/organization/o/settings/organization-details');
});

test('each address opens for who may read it, and leads back for who may not', async () => {
  const session = { userId: 'u', storeId: 's1', locale: 'en', permissions: ['store.read', 'store.settings.read', 'content.read', 'organization.read'], stores: [{ id: 's1', handle: 'shop', name: 'Shop', status: 'active' }] };
  let closed = false;
  api(({ path }) => {
    if (path === '/auth/session') return session;
    if (path === '/auth/store-profile') throw refuse(403);
    if (path === '/auth/organization') return { id: 'o', name: 'O', stores: [], entities: [company] };
    if (path === '/platform/module-access') return ['content', 'storefront'].map((id) => ({ id, available: true, routes: [] }));
    if (/^\/(platform\/activity|auth\/store-brand|content\/custom-fields\/shop)/.test(path)) {
      if (closed) throw refuse(403);
      return path.startsWith('/platform') ? audit().log : path.startsWith('/auth') ? brand : { definitions: [], values: {}, references: {} };
    }
    return [];
  });
  const Page = source('app/store/[handle]/settings/[[...section]]/page.tsx').default;
  const go = (section, searchParams = {}) => Page({ params: Promise.resolve({ handle: 'shop', section }), searchParams: Promise.resolve(searchParams) })
    .then(() => 'opened', (error) => error.redirectTo ?? error.message);
  for (const page of ['metafields', 'branding', 'audit']) assert.equal(await go(['general', page]), 'opened');
  await go(['general', 'audit'], { kind: 'Page', after: 'x' });
  assert.ok(asked.some(({ path }) => path === '/platform/activity?kind=Page&after=x'));
  assert.equal(await go(['organization-details', 'business-details', 'e1']), 'opened');
  assert.equal(await go(['organization-details', 'business-details', 'gone']), '/organization/o/settings/organization-details');
  assert.equal(await go(['general', 'nothing']), 'notFound');
  assert.equal(await go(['general', 'audit', 'more']), 'notFound');
  closed = true;
  for (const page of ['metafields', 'branding', 'audit']) assert.equal(await go(['general', page]), '/store/shop/settings/general');
});
