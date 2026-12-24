/**
 * Web · tests/private-store-files.test.mjs
 * A merchant is told that a private store does not hide its files: where the
 * store is made private, and in Files for as long as it is.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, source } from './mount.mjs';

createRequire(import.meta.url)('@deservefirst/ui').useIndexResourceState = () => ({
  selectedResources: [], clearSelection() {}, handleSelectionChange() {},
});

let unmount = async () => {};
afterEach(() => unmount());

const open = async (file, props) => {
  api(() => ({}));
  unmount = await mount(element(source(`components/${file}.tsx`)[file], { handle: 'shop', ...props }));
};
const told = () => all('Text').filter((props) => props.children === 'access.files').length;

const access = (state) => ({ access: { state, hasPassword: true, message: null, version: 1 } });
const library = (storeIsPrivate) => ({
  locale: 'en', canManage: true, usedInChoices: [],
  view: { query: '', kind: '', size: '', usedIn: '', alt: '', sort: 'newest', layout: 'list', status: 'ready', page: 1, folder: '', ownView: '' },
  ownViews: [], viewActions: {},
  files: { items: [], total: 0, page: 1, pageSize: 50, folders: [], path: [] },
  limits: { usedBytes: 0, quotaBytes: null, maxBytes: 1, maxVideoBytes: 1, types: [], storeIsPrivate },
});

test('the store access card says it while the store is private', async () => {
  await open('StoreAccess', access('private'));
  assert.equal(told(), 1);
});

test('an open store hears it when asked to confirm going private, not before', async () => {
  await open('StoreAccess', access('open'));
  assert.equal(told(), 0);
  await act(() => all('Button').find((props) => props.children === 'access.close').onClick());
  assert.equal(told(), 1);
});

test('Files says it only while the store is private', async () => {
  await open('FilesLibrary', library(true));
  assert.equal(told(), 1);
  await unmount();
  await open('FilesLibrary', library(false));
  assert.equal(told(), 0);
});
