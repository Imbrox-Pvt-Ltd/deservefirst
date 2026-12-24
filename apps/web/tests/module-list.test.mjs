/**
 * Web · tests/module-list.test.mjs
 * The operator's list of modules says at a glance who has what, and the page of
 * one module says at once when a change cannot be saved because of another.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { releaseBlocker } from '../lib/module-release.ts';
import { act, all, api, asked, element, mount, navigations, one, source, text } from './mount.mjs';

const { PlatformModules } = source('components/PlatformModules.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { PlatformModuleDetail } = source('components/platform/PlatformModuleDetail.tsx');
// Its radios are plain inputs, which this document has no events for.
let choose;
source('components/platform/ReleaseStateChooser.tsx').ReleaseStateChooser = ({ onChange }) => {
  choose = onChange;
  return null;
};

const module = (moduleId, releaseState, more = {}) => ({
  moduleId, label: moduleId, description: '', releaseState, reason: null, storeCount: 0, switchable: true,
  decided: true, version: 1, dependsOn: [], requiredBy: [], enabled: true, disabledReason: null, ...more,
});
const MODULES = [
  module('zebra', 'public'),
  module('auth', 'public', { switchable: false, requiredBy: ['content'] }),
  module('content', 'selected', { storeCount: 2, dependsOn: ['auth'] }),
  module('orders', 'off', { reason: 'Later' }),
  module('ads', 'off', { decided: false }),
];

let leave = async () => {};
afterEach(() => leave());
const rows = () => all('Row').map(({ id }) => id);

test('every state is counted on its tab, whatever is being searched for', async () => {
  leave = await mount(element(PlatformModules, { modules: MODULES, initialQuery: '', initialState: null }));
  const tabs = () => one('IndexFilters').tabs.map(({ id, content }) => [id, JSON.parse(content.slice(content.indexOf('{'))).count]);
  assert.deepEqual(tabs(), [['all', 5], ['public', 2], ['selected', 1], ['off', 2]]);
  assert.deepEqual(rows(), ['ads', 'auth', 'content', 'orders', 'zebra'], 'in the order of their names');

  await act(() => one('IndexFilters').onSelect(3));
  assert.deepEqual(rows(), ['ads', 'orders']);
  await act(() => one('IndexFilters').onQueryChange('ord'));
  assert.deepEqual(rows(), ['orders']);
  assert.deepEqual(tabs(), [['all', 5], ['public', 2], ['selected', 1], ['off', 2]]);
});

test('a row says who has the module, why nobody has, and which cannot be switched', async () => {
  leave = await mount(element(PlatformModules, { modules: MODULES, initialQuery: '', initialState: null }));
  assert.match(text(), /platform\.modules\.alwaysOn/);
  assert.match(text(), /platform\.modules\.stores\.many \{"count":2\}/);
  assert.match(text(), /platform\.modules\.reach\.offLater/);
  await act(() => all('Row').find(({ id }) => id === 'orders').onClick());
  assert.equal(navigations.at(-1), 'push /platform/modules/orders');
});

const by = (...list) => new Map(list.map((entry) => [entry.moduleId, entry]));

test('what another module needs is known before anything is sent, and only what is certain', () => {
  const on = (state, more) => module('files', state, { requiredBy: ['content'], ...more });
  const content = (state, more) => module('content', state, { dependsOn: ['files'], ...more });
  const needs = (from, to, files) => releaseBlocker(content(from), to, by(files))?.message ?? null;
  const needed = (from, to, other) => releaseBlocker(on(from), to, by(other))?.message ?? null;

  assert.equal(needs('off', 'public', on('off')), 'module.release.requires');
  assert.equal(needs('off', 'selected', on('off')), 'module.release.requires');
  assert.equal(needs('selected', 'public', on('selected')), 'module.release.requires');
  assert.equal(needs('off', 'public', on('public')), null);
  assert.equal(needs('off', 'selected', on('selected')), null, 'two lists are the server’s to compare');
  assert.equal(needs('public', 'off', on('off')), null, 'turning it off needs nothing');

  assert.equal(needed('public', 'off', content('public')), 'module.release.requiredBy');
  assert.equal(needed('public', 'selected', content('public')), 'module.release.requiredBy');
  assert.equal(needed('public', 'off', content('selected', { storeCount: 1 })), 'module.release.requiredBy');
  assert.equal(needed('public', 'off', content('selected')), null, 'released to nobody yet');
  assert.equal(needed('public', 'off', content('off')), null);
});

test('a change that would be refused is not asked about: it leads to the other module', async () => {
  api(() => []);
  const files = module('files', 'public', { requiredBy: ['content'] });
  const content = module('content', 'public', { dependsOn: ['files'] });
  leave = await mount(element(UnsavedGuardProvider, null, element(PlatformModuleDetail, {
    module: files, modules: [files, content], stores: null, storesError: null,
    history: { ok: true, entries: [], after: null }, locale: 'en',
  })));
  await act(() => choose('off'));
  assert.equal(all('Banner', ({ title }) => title === 'platform.module.blocked').length, 1);
  assert.match(text(), /module\.release\.requiredBy .*"dependents":"content"/);
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(all('Modal', ({ open }) => open).length, 0);
  assert.equal(asked.length, 0);

  await act(() => choose('public'));
  assert.equal(all('Banner').length, 0);
});
