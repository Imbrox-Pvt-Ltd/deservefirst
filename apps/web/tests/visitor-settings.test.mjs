/**
 * Web · tests/visitor-settings.test.mjs
 * Customer privacy and Customer events: each page has its address, saves what
 * was changed, and offers nothing to somebody who may only look.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { VisitorSettings } = source('components/VisitorSettings.tsx');
const { visitorHead, visitorPageAt } = source('lib/visitor-settings.ts');

const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; navigations.length = 0; asked.length = 0; });

const banner = { on: false, regions: ['EEA', 'GB'], title: null, text: null, position: 'bottom', scheme: 'light' };
const optOut = { on: false, regions: ['US'], text: null };
const privacy = { banner, optOut, version: 4, known: ['EEA', 'GB', 'US'] };
const pixel = { id: 'p1', name: 'Counter', code: 'go()', connected: false, purposes: ['analytics'], sellsData: false, version: 2 };
const show = async (page, { canManage = true, ...more } = {}) => {
  const settings = { page, privacy, pixels: [pixel], policyWritten: true, canChangePixels: true, ...more };
  leave = await mount(element(UnsavedGuardProvider, null, element(VisitorSettings, { handle: 'shop', settings, canManage })));
  await settle();
};
const rows = () => all('SettingsRow').filter(({ href }) => href).map(({ href }) => href);
// The stand-in for a card hands its actions over without drawing them.
const buttons = () => [...all('Button'), ...all('SettingsCard').flatMap(({ actions }) => (actions ? [actions.props] : []))];
const button = (words) => buttons().find(({ children }) => children === words);
const box = (label) => one('Checkbox', (props) => props.label === label);
const field = (label) => one('TextField', (props) => props.label === label);
const save = async () => { await act(() => one('ContextualSaveBar').saveAction.onAction()); await settle(); };
const sent = () => asked.filter(({ method }) => method && method !== 'GET').map(({ method, path, body }) => ({ method, path, body: typeof body === 'string' ? JSON.parse(body) : body }));

test('an address inside names one page, or none', () => {
  const at = (path) => { const [section, ...rest] = path.split('/'); return visitorPageAt(section, rest)?.kind ?? null; };
  assert.deepEqual(['privacy', 'privacy/consent-banner', 'privacy/dns', 'customer_events', 'customer_events/pixels/custom/p1'].map(at),
    ['privacy', 'consent-banner', 'dns', 'events', 'pixel']);
  for (const none of ['privacy/x', 'privacy/dns/x', 'customer_events/pixels', 'customer_events/pixels/app/1', 'customer_events/pixels/custom/1/2', 'general']) {
    assert.equal(at(none), null, none);
  }
  const head = visitorHead((key) => key, 'shop', { page: { kind: 'pixel', id: 'p1' }, privacy, pixels: [pixel] });
  assert.deepEqual([head.title, head.parent.href], ['Counter', '/store/shop/settings/customer_events']);
});

test('the overview leads to the policy, the banner and the opt-out page', async () => {
  await show({ kind: 'privacy' });
  assert.deepEqual(rows(), ['legal/privacy', 'privacy/consent-banner', 'privacy/dns'].map((path) => `/store/shop/settings/${path}`));
  await leave();
  await show({ kind: 'privacy' }, { policyWritten: null });
  assert.equal(rows().length, 2, 'no way to a policy for somebody who may not open it');
});

test('the banner is switched on and saved over the version that was read', async () => {
  api(() => ({ banner: { ...banner, on: true }, optOut, version: 5 }));
  await show({ kind: 'consent-banner' });
  assert.equal(all('ContextualSaveBar').length, 0);
  await act(() => box('privacy.banner.on').onChange(true));
  await save();
  assert.deepEqual(sent(), [{ method: 'PUT', path: '/storefront/privacy', body: { banner: { ...banner, on: true }, expectedVersion: 4 } }]);
  assert.equal(all('ContextualSaveBar').length, 0, 'saved, nothing is unsaved');
});

test('a refusal keeps what was typed', async () => {
  api(() => { throw refuse(422, { reason: 'privacy.error.titleLong', params: { max: 80 } }); });
  await show({ kind: 'consent-banner' });
  await act(() => field('privacy.banner.heading').onChange('Mine'));
  await save();
  assert.equal(field('privacy.banner.heading').value, 'Mine');
  assert.equal(all('ContextualSaveBar').length, 1);
});

test('a region ticked off and on again is no change', async () => {
  await show({ kind: 'consent-banner' });
  await act(() => box('privacy.region.eea').onChange(false));
  assert.equal(all('ContextualSaveBar').length, 1);
  await act(() => box('privacy.region.eea').onChange(true));
  assert.equal(all('ContextualSaveBar').length, 0);
});

test('somebody who may only look changes nothing', async () => {
  for (const kind of ['consent-banner', 'dns']) {
    await show({ kind }, { canManage: false });
    for (const name of ['Checkbox', 'TextField', 'Select']) assert.ok(all(name).every(({ disabled }) => disabled), `${kind} ${name}`);
    await leave();
  }
  await show({ kind: 'events' });
  assert.ok(button('pixel.add'));
  await leave();
  await show({ kind: 'events' }, { canChangePixels: false });
  assert.equal(buttons().length, 0);
  await leave();
  await show({ kind: 'pixel', id: 'p1' }, { canChangePixels: false });
  assert.equal(buttons().length, 0);
  assert.ok(all('TextField').every(({ disabled }) => disabled));
});

test('a pixel is added by name and opens', async () => {
  api(() => ({ ...pixel, id: 'p2', name: 'New' }));
  await show({ kind: 'events' }, { pixels: [] });
  await act(() => button('pixel.add').onClick());
  await act(() => field('pixel.name').onChange('New'));
  await act(() => one('Modal', ({ open }) => open).primaryAction.onAction());
  await settle();
  assert.deepEqual(sent(), [{ method: 'POST', path: '/storefront/pixels', body: { name: 'New' } }]);
  assert.ok(JSON.stringify(navigations).includes('/customer_events/pixels/custom/p2'), JSON.stringify(navigations));
});

test('a pixel is connected as it was saved, and warns when nobody will be asked', async () => {
  api(() => ({ ...pixel, connected: true, version: 3 }));
  await show({ kind: 'pixel', id: 'p1' });
  await act(() => field('pixel.javascript').onChange('stop()'));
  assert.equal(button('pixel.connect').disabled, true, 'what is typed is not saved yet');
  await act(() => one('ContextualSaveBar').discardAction.onAction());
  await act(() => button('pixel.connect').onClick());
  await settle();
  assert.deepEqual(sent().at(-1).body, { connected: true, expectedVersion: 2 });
  assert.equal(all('Banner', ({ title }) => title === 'pixel.waits.title').length, 1);
});
