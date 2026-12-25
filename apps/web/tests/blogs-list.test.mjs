/**
 * Web · tests/blogs-list.test.mjs
 * The blogs of a store are searched, narrowed and put in order by the address,
 * though they all come at once.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { address, element, mount, one, source } from './mount.mjs';

const { BlogsList } = source('components/BlogsList.tsx');
const { listQueryFrom } = source('lib/stores.ts');

const blog = (title, commentPolicy, updatedAt) => ({ id: title, title, handle: title.toLowerCase(), commentPolicy, updatedAt });
const BLOGS = [blog('News', 'open', '2026-01-02'), blog('Élan', 'disabled', '2026-01-03'), blog('Field notes', 'open', '2026-01-01')];

let leave = async () => {};
afterEach(async () => { address.search = ''; await leave(); });

const shown = async (search) => {
  address.search = search;
  leave = await mount(element(BlogsList, { handle: 'shop', blogs: BLOGS, canManage: true, now: 0 }));
  const rows = one('ListScreen').connection.nodes.map(({ id }) => id);
  await leave();
  leave = async () => {};
  return rows;
};

test('blogs come by name, whatever its accents, until another order is chosen', async () => {
  assert.deepEqual(await shown(''), ['Élan', 'Field notes', 'News']);
  assert.deepEqual(await shown('order=updatedAt+desc'), ['Élan', 'News', 'Field notes']);
  assert.deepEqual(await shown('order=title+desc'), ['News', 'Field notes', 'Élan']);
});

test('a search and a filter narrow them together', async () => {
  assert.deepEqual(await shown('query=commentPolicy%3Aopen'), ['Field notes', 'News']);
  assert.deepEqual(await shown('query=commentPolicy%3Aopen+field'), ['Field notes']);
  assert.deepEqual(await shown('query=nothing'), []);
});

test("a list's own order is asked for only where nobody chose one", () => {
  const order = { field: 'updatedAt', direction: 'desc' };
  const own = { id: 'v', query: '', shared: false, sort: { field: 'title', direction: 'asc' } };
  assert.equal(listQueryFrom({}, [], order).get('order'), 'updatedAt desc');
  assert.equal(listQueryFrom({ order: '' }, [], order).get('order'), 'updatedAt desc');
  assert.equal(listQueryFrom({ order: 'title asc' }, [], order).get('order'), 'title asc');
  assert.equal(listQueryFrom({ savedViewId: 'v' }, [own], order).get('order'), 'title asc');
  assert.equal(listQueryFrom({}).get('order'), null);
});
