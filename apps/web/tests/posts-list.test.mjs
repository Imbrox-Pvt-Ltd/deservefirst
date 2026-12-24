/**
 * Web · tests/posts-list.test.mjs
 * What the list of blog posts offers when it shows no rows.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { address, api, element, mount, one, source } from './mount.mjs';

const view = (id, query) => ({ id, entity: 'BlogPost', name: id, query, sort: null, columns: [], shared: true, position: 0 });
const screen = () => element(source('components/content/ContentIndex.tsx').ContentIndex, {
  kind: 'post', handle: 'shop', columns: [], filters: [], views: [view('all', ''), view('hidden', 'visibility:hidden')],
  connection: { nodes: [], pageInfo: {}, totalCount: 0 },
  clock: { timeZone: 'UTC', locale: 'en' }, now: 0, rights: { manage: true, publish: true },
  list: { fields: [], shown: [] }, fields: [],
});

let leave = async () => {};
afterEach(async () => { address.search = ''; await leave(); });

for (const [search, offered] of [
  ['', false], ['savedViewId=all', false], ['savedViewId=hidden', true], ['query=linen', true],
]) {
  test(`an empty list at "?${search}" ${offered ? 'still leads' : 'does not lead'} to the comments`, async () => {
    api(() => []);
    address.search = search;
    leave = await mount(screen());
    const labels = one('ListScreen').secondaryActions.map(({ label }) => label);
    assert.equal(labels.includes('comments.manage'), offered, labels.join());
  });
}
