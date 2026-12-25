/**
 * Web · tests/small-points.test.mjs
 * The small points two testers found: a word for what worked, the right word for
 * what is hidden, nothing offered that would be refused, and a small thumbnail.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, one, source, text, toasts } from './mount.mjs';
import { definition, entry, props } from './entry-form.mjs';

let leave = async () => {};
afterEach(async () => { toasts.length = 0; await leave(); leave = async () => {}; });
const settle = (ms = 20) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

test('a copied entry says so', async () => {
  const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');
  api(({ path }) => (/duplicate/.test(path) ? { ...entry, id: 'copy' } : entry));
  leave = await mount(element(MetaobjectEntryForm, { ...props, definition, rights: { manage: true, publish: true }, entry }));
  const copy = one('Page').secondaryActions.find(({ content }) => content === 'page.duplicate');
  await act(() => copy.onAction());
  await settle();
  assert.deepEqual(toasts, ['cms.duplicated.entry']);
});

test('a saved alt text says so where the person is, however far down', async () => {
  const { FileDetails } = source('components/FileDetails.tsx');
  const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
  let alt = '';
  api(({ method, path, body }) => {
    if (method !== 'GET' && path.startsWith('/files/files/f1')) alt = body.alt;
    return path.startsWith('/files/files/f1') ? {
      id: 'f1', name: 'a.jpg', alt, mimeType: 'image/jpeg', sizeBytes: 9, storageKey: 'files/f1-a.jpg', width: 1, height: 1,
      status: 'ready', createdAt: '2026-01-01T00:00:00Z', version: 1, contentVersion: 'x', unchecked: false, focalPoint: null,
      url: 'http://x/files/s/files/f1-a.jpg', usedIn: [], locked: false,
    } : { storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions: ['files.write'] };
  });
  leave = await mount(element(UnsavedGuardProvider, null, element(FileDetails, {
    handle: 'shop', id: 'f1', locale: 'en', canManage: true, onClose() {}, onChanged() {},
    limits: { maxBytes: 1e6, maxVideoBytes: 1e6, types: [], resizesImages: true, usedBytes: 0, quotaBytes: null },
  })));
  await settle();
  assert.equal(all('Banner').length, 0);
  await act(() => one('TextField', ({ label }) => label === 'files.alt').onChange('Hills'));
  await act(() => one('Modal', ({ size }) => size === 'large').primaryAction.onAction());
  await settle();
  assert.equal(one('Banner').tone, 'success');
  const styles = [];
  const walk = (node) => { if (node.style?.position === 'sticky') styles.push(node.textContent); node.childNodes.forEach(walk); };
  walk(document.body);
  assert.deepEqual(styles, ['files.saved']);
});

test('a hidden page or post is called hidden where a record is chosen, an entry that is not shown a draft', async () => {
  const { EntryPicker } = source('components/custom-fields/EntryPicker.tsx');
  for (const [kind, word] of [['article', 'articles.visibility.hidden'], ['page', 'page.visibility.hidden'], ['entry', 'metaobject.status.draft']]) {
    api(({ path }) => (/session/.test(path) ? { storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions: [] }
      : [{ id: 'a', name: 'Seen', status: 'published' }, { id: 'b', name: 'Unseen', status: 'draft' }]));
    leave = await mount(element(EntryPicker, {
      handle: 'shop', title: 'Related', kind, contentTypeId: kind === 'entry' ? 't' : null, chosen: [], several: false, onChoose() {}, onClose() {},
    }));
    await settle(60);
    assert.match(text(), /Unseen/);
    assert.deepEqual(all('Badge').map(({ children }) => children), [word]);
    await leave();
    leave = async () => {};
  }
});

test('the content type is offered for editing to whoever may define it, and to nobody else', async () => {
  const { EntryIndex } = source('components/content/EntryIndex.tsx');
  for (const [rights, offered] of [[{ manage: false, publish: false }, []], [{ manage: true, publish: true }, []], [{ manage: false, publish: false, define: true }, ['fieldList.type']]]) {
    api(() => []);
    leave = await mount(element(EntryIndex, {
      handle: 'shop', definition, connection: { nodes: [], pageInfo: {} }, search: '', list: { fields: [], shown: [] },
      views: [], viewActions: {}, clock: { timeZone: 'UTC', locale: 'en' }, now: 0, rights,
    }));
    assert.deepEqual(one('ListScreen').secondaryActions.map(({ label }) => label), offered);
    await leave();
    leave = async () => {};
  }
});

test('whoever may only read the settings can change none of the fields modules add', async () => {
  const { StoreSettings } = source('components/StoreSettings.tsx');
  const setting = (key, kind, more = {}) => ({ moduleId: 'm', key, kind, group: 'general', section: 'Store defaults', label: key, help: '', defaultValue: '', ...more });
  const contributed = [
    setting('weight', 'select', { options: [{ label: 'kg', value: 'kg' }] }),
    setting('oversell', 'boolean'), setting('prefix', 'text', { section: 'Requests' }), setting('days', 'number', { section: 'Requests' }),
  ];
  const calls = [];
  for (const canManageSettings of [false, true]) {
    api(({ method, path }) => { if (method !== 'GET') calls.push(path); return null; });
    leave = await mount(element(StoreSettings, {
      handle: 'shop', storeName: 'Shop', organizationName: 'O', storeCount: 1, section: 'general', contributed,
      effective: contributed.map(({ key }) => ({ key, value: '', source: 'store' })),
      subscriptions: [], deliveries: [], eventTypes: [], partnerAccess: [], installedApps: [], charges: [], policies: [], staff: [],
      staffOverview: null, viewerId: 'u', locale: 'en', storeId: 's1', locations: [], countries: [], domains: [], hiddenSections: [],
      profile: null, shippingRates: null, paymentMethods: null, canManageSettings,
    }));
    const fields = ['Select', 'Checkbox', 'TextField'].flatMap((name) => all(name));
    assert.equal(fields.length, 4);
    assert.deepEqual(fields.map(({ disabled }) => Boolean(disabled)), Array(4).fill(!canManageSettings));
    assert.equal(all('Button', ({ children }) => children === 'settings.resetInherited').length, canManageSettings ? 4 : 0);
    if (!canManageSettings) await act(() => all('TextField').forEach(({ onBlur }) => onBlur()));
    assert.deepEqual(calls, []);
    await leave();
    leave = async () => {};
  }
});

test('a list asks for a small copy of a picture of the library, and leaves any other address alone', () => {
  const { smallCopyOf } = source('lib/media.ts');
  const own = 'http://x/files/s1/files/6df200bd-4fe6-4e4e-8a76-05dec75371f9-harbour.jpg';
  assert.equal(smallCopyOf(`${own}?v=1`, 80), `${own}?v=1&width=80`);
  assert.equal(smallCopyOf(own, 80), `${own}?width=80`);
  for (const other of ['https://cdn.test/a.jpg', own.replace('.jpg', '.svg')]) assert.equal(smallCopyOf(other, 80), other);
  const { ContentIndex } = source('components/content/ContentIndex.tsx');
  assert.ok(ContentIndex);
  const list = readFileSync(new URL('../components/content/ContentIndex.tsx', import.meta.url), 'utf8');
  assert.match(list, /src=\{smallCopyOf\(image\.url, 80\)\}/);
});

test('no screen puts a colon after a translated name by itself: French has a space before it', () => {
  const root = new URL('../components/', import.meta.url);
  const glued = readdirSync(root, { recursive: true }).filter((name) => String(name).endsWith('.tsx'))
    .filter((name) => /\bt\([^\n]*\)\}:(\s|$)/m.test(readFileSync(new URL(String(name), root), 'utf8')));
  assert.deepEqual(glued, []);
});
