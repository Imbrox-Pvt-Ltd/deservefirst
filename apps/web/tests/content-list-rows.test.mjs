/**
 * Web · tests/content-list-rows.test.mjs
 * Where a row of the content types leads: to its entries, by click and by link.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { api, element, mount, navigations, one, source } from './mount.mjs';

let leave = async () => {};
afterEach(() => leave());

const list = async (more) => {
  api(() => null);
  const { EntityList } = source('components/EntityList.tsx');
  leave = await mount(element(EntityList, {
    title: 'nav.store.metaobjects', handle: 'shop', urlSegment: 'content/metaobjects', resourceName: { singular: 'one', plural: 'many' },
    columns: [{ field: 'name', label: 'name' }], connection: { nodes: [], pageInfo: {} }, views: [], ...more,
  }));
  return one('ListScreen');
};

test('a content type opens its entries', async () => {
  const { rowHref, onRowClick } = await list({ rowsAt: { urlSegment: 'content/metaobjects/entries', field: 'type' } });
  assert.equal(rowHref({ id: 'd', type: 'recipe' }), '/store/shop/content/metaobjects/entries/recipe');
  onRowClick({ id: 'd', type: 'recipe' });
  assert.deepEqual(navigations, ['push /store/shop/content/metaobjects/entries/recipe']);
});

test('any other list opens the record itself', async () => {
  assert.equal((await list()).rowHref({ id: 'd' }), '/store/shop/content/metaobjects/d');
});
