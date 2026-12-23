/**
 * Contracts · tests/navigation-access.test.mjs
 * A store sees the rows of the modules it has, and an address it cannot open is
 * explained rather than failed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SETTINGS_NAV,
  SETTINGS_ORG_NAV,
  availableModuleIds,
  closedSettings,
  composeNavigation,
  coreNavigation,
  describeNavigation,
  settingsEntry,
  unavailableScreen,
} from '../dist/index.js';

const GRANTS = new Set(
  coreNavigation('acme').flatMap((section) =>
    section.items.flatMap((item) => [item, ...(item.children ?? [])].map((row) => row.permission)),
  ),
);
const row = (moduleId, id, parentId, section, path) => ({
  moduleId, parentId, section, position: 1,
  item: { id, label: id, path, permission: 'store.read' },
});
const FILES = row('files', 'files', 'content', 'primary', '/store/acme/content/files');
const COMMERCE = [
  row('discounts', 'discounts', undefined, 'primary', '/store/acme/discounts'),
  row('orders', 'drafts', 'orders', 'primary', '/store/acme/draft_orders'),
];
const railOf = (modules, contributed = [FILES, ...COMMERCE], grants = GRANTS) =>
  composeNavigation('acme', contributed, grants, new Set(modules))
    .filter((section) => section.items.length > 0)
    .flatMap((section) => section.items)
    .map((item) => [item.id, ...(item.children ?? []).map((child) => child.id)]);

test('a blog-only store has a complete rail with no commerce in it', () => {
  assert.deepEqual(railOf(['content', 'storefront', 'files']), [
    ['home'],
    ['content', 'metaobjects', 'files', 'menus', 'blog-posts', 'messages'],
    ['online-store', 'themes', 'pages'],
  ]);
});

test('a parent goes with its last child, and opens its first one until then', () => {
  assert.deepEqual(railOf(['storefront']), [['home'], ['content', 'messages'], ['online-store', 'themes']]);
  assert.deepEqual(railOf(['files']), [['home'], ['content', 'files']]);
  const [, sales] = composeNavigation('acme', [], GRANTS, new Set(['content']));
  assert.equal(sales.items[0].path, '/store/acme/pages', 'no themes, so it opens Pages');
});

test('a section whose own list is missing still leads to the rows it has', () => {
  const rail = composeNavigation('acme', [], GRANTS, new Set(['inventory']));
  const products = rail[0].items.find((item) => item.id === 'products');
  assert.deepEqual(products.children.map((c) => c.id), ['inventory', 'purchase-orders', 'transfers']);
  assert.equal(products.path, products.children[0].path);
});

test('permission still decides, module or not', () => {
  const rail = railOf(['content', 'storefront'], [], new Set(['store.read', 'store.themes.read']));
  assert.deepEqual(rail, [['home'], ['online-store', 'themes']]);
});

const ACCESS = [
  { id: 'content', available: true, routes: ['/store/:handle/pages/:id', '/store/:handle/content/menus'] },
  { id: 'catalog', available: false, routes: ['/store/:handle/products', '/store/:handle/products/:id'] },
  { id: 'inventory', available: true, routes: ['/store/:handle/products/inventory'] },
  { id: 'orders', available: false, routes: ['/store/:handle/orders'] },
  { id: 'payments', available: false, routes: [] },
];
const missing = (path) => unavailableScreen('acme', path, ACCESS);

test('a direct address into a missing module is named, at any depth', () => {
  assert.equal(missing('/store/acme/products/p-1').labelKey, 'nav.store.products');
  assert.equal(missing('/store/acme/orders/o-1/edit').labelKey, 'nav.store.orders');
  assert.notEqual(missing('/store/acme/settings/payments'), null);
});

test('an address the store does have is left alone', () => {
  for (const path of ['/store/acme', '/store/acme/pages/p-1', '/store/acme/settings/general',
    '/store/acme/products/inventory', '/store/acme/search', '/store/acme/nothing']) {
    assert.equal(missing(path), null, path);
  }
});

test('nothing is declared missing when availability could not be read', () => {
  assert.equal(unavailableScreen('acme', '/store/acme/products', []), null);
  assert.deepEqual([...availableModuleIds(ACCESS)], ['content', 'inventory']);
});

test('settings rows a blog-only store cannot use are owned by a module', () => {
  const owned = SETTINGS_NAV.filter((entry) => entry.modules).map((entry) => entry.id);
  for (const id of ['payments', 'checkout', 'shipping', 'taxes', 'locations']) assert.ok(owned.includes(id), id);
  assert.ok(!owned.includes('general'));
});

test('the described rail says which core rows the store has', () => {
  const rows = describeNavigation('acme', GRANTS, new Set(['content'])).flatMap((section) => section.items);
  assert.deepEqual(rows.filter((entry) => entry.available).map((entry) => entry.id), ['home', 'content', 'online-store']);
});

test('a writer is offered what a writer can use, even in a store that sells', () => {
  const author = ['store.read', 'content.read', 'content.manage', 'files.read', 'files.write'];
  const everything = ['content', 'files', 'storefront', 'catalog', 'orders', 'customers', 'inventory', 'discounts'];
  const core = [{ ...FILES, item: { ...FILES.item, permission: 'files.read' } }];
  assert.deepEqual(railOf(everything, core, new Set(author)), [
    ['home'],
    ['content', 'metaobjects', 'files', 'menus', 'blog-posts'],
    ['online-store', 'pages'],
  ]);

  const rows = [...SETTINGS_ORG_NAV, ...SETTINGS_NAV].map((entry) => entry.id);
  const closed = closedSettings(author);
  assert.deepEqual(rows.filter((id) => !closed.includes(id)), [], 'a policy is public once saved, so not a writer’s');
  const editor = [...author, 'content.publish'];
  assert.deepEqual(rows.filter((id) => !closedSettings(editor).includes(id)), ['policies']);
  const available = new Set(everything);
  assert.equal(settingsEntry('acme', editor, available), '/store/acme/settings/policies');
  assert.equal(settingsEntry('acme', ['store.settings.read'], available), '/store/acme/settings/general');
  assert.equal(settingsEntry('acme', ['store.read'], available), null, 'nothing to open is no row');
  assert.equal(settingsEntry('acme', ['payments.read'], available), null, 'nor is a module the store lacks');
});
