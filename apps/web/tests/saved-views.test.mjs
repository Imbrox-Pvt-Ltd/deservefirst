/**
 * Web · tests/saved-views.test.mjs
 * A list page shows a person's own views behind its own, asks for the rows of
 * the open one, and changes them through the API with the page read anew.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, api, asked, mount, navigations, one, refuse, source } from './mount.mjs';

const { libraryViewOf, libraryViewText, viewsPath } = source('lib/view-lists.ts');
const { viewFrom } = source('lib/media.ts');

const own = { id: 'v1', name: 'Soups', query: 'status:draft soup', sort: null, shared: false, columns: [], position: 9, version: 2, stale: false };
const PAGES = {
  'app/store/[handle]/pages/page.tsx': ['/content/views/pages', '/content/pages?', 'EntityList'],
  'app/store/[handle]/content/articles/page.tsx': ['/content/views/blog_posts', '/content/blog_posts?', 'EntityList'],
  'app/store/[handle]/content/comments/page.tsx': ['/content/views/comments', '/content/comments?', 'ListScreen'],
  'app/store/[handle]/content/metaobjects/page.tsx': ['/content/views/metaobject-definitions', '/content/metaobject-definitions?', 'EntityList'],
  'app/store/[handle]/content/metaobjects/entries/[type]/page.tsx': ['/content/views/entries/t1', '/content/metaobject-definitions/t1/entries?', 'EntityList'],
};

let leave = async () => {};
afterEach(() => leave());

const answers = ({ method, path }) => {
  if (path.includes('/views/')) return method === 'GET' ? { views: [own], max: 50 } : { ...own, id: 'v2', name: 'Copy' };
  if (path.startsWith('/auth/session')) return { userId: 'u1', storeId: 's1', locale: 'en', stores: [{ id: 's1', handle: 'shop', timeZone: 'UTC' }], permissions: ['content.read'] };
  if (path.endsWith('/detail')) return { id: 't1', type: 't1', name: 'Recipe', fields: [], settings: {} };
  if (path.includes('/entries')) return { definition: { id: 't1', name: 'Recipe', fields: [], settings: {} }, entries: [], pageInfo: {} };
  if (path.startsWith('/content/field-lists')) return { ready: true, done: 0, total: 0, repeated: [], fields: [] };
  return [];
};

for (const [page, [views, rows]] of Object.entries(PAGES)) {
  test(`${views}: the own view is a tab, and its rows are asked for`, async () => {
    api(answers);
    const Page = source(page).default;
    leave = await mount(await Page({ params: Promise.resolve({ handle: 'shop', type: 't1' }), searchParams: Promise.resolve({ savedViewId: 'v1' }) }));
    assert.deepEqual(all('ErrorState'), []);
    const props = one('ListScreen');
    assert.deepEqual([props.views[0].shared, props.views.at(-1).id], [true, 'v1']);
    const list = asked.find(({ path }) => path.startsWith(rows));
    assert.equal(new URLSearchParams(list.path.split('?')[1]).get('query'), own.query);

    const { create, save, rename, duplicate, remove } = props.viewActions;
    asked.length = 0;
    navigations.length = 0;
    assert.equal((await create('Soups', 'soup')).view.id, 'v2');
    await save('v1', 'tea');
    await rename('v1', 'Teas');
    await duplicate('v1', 'Copy');
    assert.deepEqual(await remove('v1'), { ok: true });
    assert.deepEqual(
      asked.filter(({ method }) => method !== 'GET').map(({ method, path, body }) => [method, path, body]),
      [
        ['POST', views, { name: 'Soups', query: 'soup' }],
        ['PATCH', `${views}/v1`, { query: 'tea' }],
        ['PATCH', `${views}/v1`, { name: 'Teas' }],
        ['POST', `${views}/v1/duplicate`, { name: 'Copy' }],
        ['DELETE', `${views}/v1`, undefined],
      ],
    );
    assert.equal(navigations.filter((line) => line.startsWith('revalidate')).length, 5);
  });
}

test('the order is part of a view of entries, and of no other list', async () => {
  const sorted = { ...own, sort: { field: 'displayName', direction: 'desc' } };
  api((call) => (call.path.includes('/views/') && call.method === 'GET' ? { views: [sorted] } : answers(call)));
  const Page = source('app/store/[handle]/content/metaobjects/entries/[type]/page.tsx').default;
  const orderAsked = async (search) => {
    asked.length = 0;
    const drawn = await Page({ params: Promise.resolve({ handle: 'shop', type: 't1' }), searchParams: Promise.resolve(search) });
    const { path } = asked.find((call) => call.path.startsWith('/content/metaobject-definitions/t1/entries?'));
    return [new URLSearchParams(path.split('?')[1]).get('order'), drawn];
  };
  const [order, drawn] = await orderAsked({ savedViewId: 'v1' });
  assert.equal(order, 'displayName desc');
  assert.equal((await orderAsked({ savedViewId: 'v1', order: 'displayName asc' }))[0], 'displayName asc');
  assert.equal((await orderAsked({ savedViewId: 'v1', order: '' }))[0], null);
  assert.equal((await orderAsked({ savedViewId: 'all' }))[0], null);

  leave = await mount(drawn);
  const { viewActions } = one('ListScreen');
  assert.equal(viewActions.keepsSort, true);
  asked.length = 0;
  await viewActions.create('A', 'soup', 'displayName asc');
  await viewActions.save('v1', 'soup', null);
  assert.deepEqual(asked.filter(({ method }) => method !== 'GET').map(({ body }) => body.order), ['displayName asc', null]);
  assert.equal(source('lib/saved-views.ts').viewActions('posts').keepsSort, false);
});

test('a refusal is said in words, and views that cannot be read leave the list', async () => {
  const Page = source('app/store/[handle]/pages/page.tsx').default;
  api((call) => {
    if (call.path.includes('/views/')) throw refuse(409, { code: 'conflict', detail: 'x', reason: 'view.error.name.taken' });
    return answers(call);
  });
  leave = await mount(await Page({ params: Promise.resolve({ handle: 'shop' }), searchParams: Promise.resolve({}) }));
  const { views, viewActions } = one('ListScreen');
  assert.ok(views.length > 0 && views.every(({ shared }) => shared));
  const answer = await viewActions.create('Soups', '');
  assert.equal(answer.ok, false);
  assert.ok(answer.message && answer.message !== 'error.unknown');
});

test('a library view is kept as a search, and comes back the same', () => {
  const view = viewFrom({ kind: 'image', size: 'large', usedIn: 'none', alt: 'missing', status: 'archived', query: 'summer logo', layout: 'grid' });
  const back = libraryViewOf(libraryViewText(view), view);
  assert.deepEqual(back, view);
  assert.equal(libraryViewText(viewFrom({})), '');
});

test('a name that is no list has no address', () => {
  for (const name of ['', 'orders', 'constructor', '__proto__']) assert.equal(viewsPath(name), null);
  assert.equal(viewsPath('entries:../x'), '/content/views/entries/..%2Fx');
});
