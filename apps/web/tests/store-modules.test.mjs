/**
 * Web · tests/store-modules.test.mjs
 * An operator gives a store a module, or takes it away, from the store's page.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, text } from './mount.mjs';

const { StoreModules } = source('components/platform/StoreModules.tsx');

const module = (moduleId, releaseState, more = {}) => ({
  moduleId, label: moduleId, available: releaseState === 'public', decidedBy: 'platform', reason: null,
  releaseState, decided: true, listed: false, version: 7, switchable: true, ...more,
});

let leave = async () => {};
afterEach(() => leave());
const open = async (modules, canRelease = true) => {
  leave = await mount(element(StoreModules, { storeId: 's1', storeName: 'Acme', modules, canRelease }));
};
const buttons = () => all('Button');
const dialog = () => all('Modal', (props) => props.open);
const links = () => all('Link').map((props) => props.url);

test('giving is one press, with the version on the screen', async () => {
  api(() => ({ moduleId: 'orders', version: 8 }));
  await open([module('orders', 'selected')]);
  await act(() => one('Button').onClick());
  assert.deepEqual(asked, [{
    method: 'PUT', path: '/platform/module-states/orders/stores',
    body: { add: ['s1'], remove: [], expectedVersion: 7 },
  }]);
  assert.match(text(), /platform\.stores\.module\.given/);
  assert.ok(navigations.includes('refresh'));
});

test('removing states the effect and waits for a yes', async () => {
  api(() => ({ moduleId: 'orders', version: 8 }));
  await open([module('orders', 'selected', { listed: true, available: true })]);
  await act(() => one('Button').onClick());
  assert.deepEqual(asked, [], 'nothing is sent before the answer');
  assert.match(text(), /platform\.stores\.module\.remove\.body .*Acme/);

  await act(() => dialog()[0].secondaryAction.onAction());
  assert.equal(dialog().length, 0);
  assert.deepEqual(asked, []);

  await act(() => one('Button').onClick());
  await act(() => dialog()[0].primaryAction.onAction());
  assert.deepEqual(asked[0].body, { add: [], remove: ['s1'], expectedVersion: 7 });
  assert.equal(dialog().length, 0);
});

test('Off, Public and fixed modules have no switch here, only words and a way to the release', async () => {
  await open([
    module('orders', 'public'),
    module('content', 'off', { reason: 'Incident' }),
    module('files', 'off', { decided: false, decidedBy: 'undecided' }),
    module('auth', 'public', { switchable: false }),
  ]);
  assert.equal(buttons().length, 0);
  assert.match(text(), /modules\.fixed.*module\.offEverywhere.*offBecause.*Incident.*module\.undecided.*module\.public/);
  const page = (id) => `/platform/modules/${id}`;
  // By name. Each once, and once more beside each reason that can be acted on.
  assert.deepEqual(links(), ['auth', 'content', 'content', 'files', 'files', 'orders', 'orders'].map(page));
});

test('somebody else’s change is said, nothing is retried, and theirs is loaded when asked', async () => {
  api(() => { throw refuse(409, { code: 'conflict', reason: 'module.release.conflict', params: { module: 'orders' } }); });
  await open([module('orders', 'selected')]);
  await act(() => one('Button').onClick());
  assert.equal(asked.length, 1);
  assert.equal(one('Banner').title, 'platform.module.conflict.title');
  assert.deepEqual(navigations, []);
  await act(() => one('Banner').action.onAction());
  assert.deepEqual(navigations, ['refresh']);
  assert.equal(all('Banner').length, 0);
});

test('a refusal is a sentence', async () => {
  api(() => { throw refuse(422, { reason: 'module.release.requires', params: { module: 'orders' } }); });
  await open([module('orders', 'selected')]);
  await act(() => one('Button').onClick());
  assert.match(text(), /^module\.release\.requires/);
});

test('an operator who may not release modules sees no switch and no dead link', async () => {
  await open([module('orders', 'selected'), module('content', 'public')], false);
  assert.equal(buttons().length, 0);
  assert.deepEqual(links(), []);
});
