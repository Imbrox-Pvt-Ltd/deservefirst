/**
 * Web · tests/store-language.test.mjs
 * The home of a store nobody can read yet says its language and how to change it.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';
import { all, api, asked, mount, source, text } from './mount.mjs';

const { default: StoreHome } = source('app/store/[handle]/page.tsx');

let unmount = async () => {};
afterEach(() => unmount());

const home = async ({ state, permissions }) => {
  api(({ path }) => {
    if (path === '/auth/session') return { userId: 'u', storeId: 's', permissions, stores: [{ id: 's', handle: 'shop', name: 'Shop' }] };
    if (path === '/storefront/access') return { state, hasPassword: false, message: null, version: 1 };
    if (path === '/auth/store-profile') return { defaultLocale: 'fr-FR' };
    return [];
  });
  unmount = await mount(await StoreHome({ params: Promise.resolve({ handle: 'shop' }) }));
};
const change = () => all('Button', (props) => props.children === 'storeLanguage.change');

test('it is said while the store is private, with the way to change it', async () => {
  await home({ state: 'private', permissions: ['store.settings.read', 'store.settings.manage'] });
  assert.equal(all('Banner', (props) => /^storeLanguage\.title .*fr-FR/.test(props.title)).length, 1);
  assert.equal(change()[0].url, '/store/shop/settings/languages');
  await unmount();

  // Whoever may read the settings and not change them is told, and offered nothing.
  await home({ state: 'private', permissions: ['store.settings.read'] });
  assert.match(text(), /storeLanguage\.body/);
  assert.equal(change().length, 0);
});

test('an open store says nothing of it, and nobody asks what they may not read', async () => {
  for (const seen of [
    { state: 'open', permissions: ['store.settings.read', 'store.settings.manage'] },
    { state: 'private', permissions: [] },
  ]) {
    await home(seen);
    assert.doesNotMatch(text(), /storeLanguage/);
    assert.ok(!asked.some(({ path }) => path === '/auth/store-profile'));
    await unmount();
  }
});

test('the sentences exist in both languages', () => {
  for (const key of ['storeLanguage.title', 'storeLanguage.body', 'storeLanguage.change']) {
    assert.ok(en[key] && fr[key] && en[key] !== fr[key], key);
  }
});
