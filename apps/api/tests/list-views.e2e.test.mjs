/**
 * apps/api · tests/list-views.e2e.test.mjs
 * Saved views of the lists: made, renamed, changed, copied and deleted over
 * HTTP, one person's in one store, and holding only what the list knows.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const LISTS = {
  '/content/views/blog_posts': 'visibility:hidden tag:"summer sale" words',
  '/content/views/pages': 'status:draft about',
  '/content/views/comments': 'status:spam',
  '/content/views/metaobject-definitions': 'recipe',
  '/files/views/files': 'kind:image size:large usedIn:none logo',
  '/storefront/views/url-redirects': 'createdBySystem:true old',
};

let api;
let owner;
let elsewhere;
let editor;
let typeId;

const ok = async (promise, status = 200) => {
  const answer = await promise;
  assert.equal(answer.status, status, JSON.stringify(answer));
  return answer.data;
};
const refused = async (promise, status, reason) => {
  const answer = await promise;
  assert.deepEqual([answer.status, answer.reason], [status, reason]);
};
const names = async (person, list) => (await ok(person('GET', list))).views.map(({ name }) => name);

before(async () => {
  if (!OWN_API_WANTED) return void console.log(skipNote('saved views', OWN_API_NEEDS));
  api = await startOwnApi('_views', { MAIL_TRANSPORT: 'memory' });
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await ok(owner('POST', '/auth/switch-store', { storeId: US }));
  elsewhere = await crowd.signIn('dev@acme.test');
  await ok(elsewhere('POST', '/auth/switch-store', { storeId: IN }));
  // The schema outlives a run, and one that broke off leaves its views.
  for (const [person, list] of [owner, elsewhere].flatMap((person) => Object.keys(LISTS).map((list) => [person, list]))) {
    for (const { id } of (await ok(person('GET', list))).views) await ok(person('DELETE', `${list}/${id}`));
  }
  editor = await crowd.hire(owner, 'editor', await crowd.readyMade(owner, 'content-editor'), [US]);
  ({ id: typeId } = await ok(owner('POST', '/content/metaobject-definitions', {
    name: `Recipe ${run}`, type: `recipe_${run}`,
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text', filterable: true }],
  }), 201));
});
after(async () => api?.stop());

describe('saved views', { skip: !OWN_API_WANTED, concurrency: 1 }, () => {
  test('every list keeps, renames, changes, copies and forgets one', async () => {
    for (const [list, query] of [...Object.entries(LISTS), [`/content/views/entries/${typeId}`, 'status:draft soup']]) {
      const made = await ok(owner('POST', list, { name: `  Mine   ${run} `, query }), 201);
      assert.deepEqual([made.name, made.query, made.shared, made.sort, made.stale, made.version], [`Mine ${run}`, query, false, null, false, 1], list);

      const renamed = await ok(owner('PATCH', `${list}/${made.id}`, { name: `Yours ${run}`, version: 1 }));
      assert.deepEqual([renamed.name, renamed.query, renamed.version], [`Yours ${run}`, query, 2]);
      const changed = await ok(owner('PATCH', `${list}/${made.id}`, { query: 'only words', order: 'createdAt desc' }));
      assert.deepEqual([changed.query, changed.sort], ['only words', { field: 'createdAt', direction: 'desc' }]);

      const copy = await ok(owner('POST', `${list}/${made.id}/duplicate`, { name: `Copy ${run}` }), 201);
      assert.notEqual(copy.id, made.id);
      const { views, max } = await ok(owner('GET', list));
      assert.equal(max, 50);
      assert.deepEqual(views.map(({ name, query: asked, position }) => [name, asked, position]), [[`Yours ${run}`, 'only words', 0], [`Copy ${run}`, 'only words', 1]]);

      for (const { id } of views) await ok(owner('DELETE', `${list}/${id}`));
      await refused(owner('DELETE', `${list}/${made.id}`), 404, 'view.error.missing');
      assert.deepEqual(await names(owner, list), []);
    }
  });

  test('a list takes the filters and orders it knows, and no others', async () => {
    const posts = '/content/views/blog_posts';
    for (const [list, query] of [
      [posts, 'password:x'], [posts, 'status:gone'], [posts, 'visibility:sometimes'], [posts, 'publishedAt:>soon'],
      [posts, 'store_id:seed-store-in'], ['/files/views/files', 'storageKey:a'], ['/files/views/files', 'folder:abc'],
      ['/content/views/pages', 'constructor:x'], [`/content/views/entries/${typeId}`, 'fields.nothing:x'],
    ]) {
      await refused(owner('POST', list, { name: 'No', query }), 422, 'view.error.filter');
    }
    await refused(owner('POST', posts, { name: 'No', order: 'body desc' }), 422, 'view.error.filter');
    await refused(owner('POST', posts, { name: 'No', order: 'title; DROP TABLE x' }), 422, 'view.error.query');
    await refused(owner('POST', posts, { name: 'No', query: { $ne: 1 } }), 422, 'view.error.query');
    await refused(owner('POST', posts, { name: 'No', query: 'a'.repeat(2001) }), 422, 'view.error.long');
    for (const name of ['', '   ', 'x'.repeat(41), undefined, 7]) await refused(owner('POST', posts, { name }), 422, 'view.error.name');
    assert.deepEqual(await names(owner, posts), []);
  });

  test('one name once, whatever its case, and a stale change is refused', async () => {
    const list = '/content/views/pages';
    const one = await ok(owner('POST', list, { name: 'Été' }), 201);
    const two = await ok(owner('POST', list, { name: 'Other' }), 201);
    await refused(owner('POST', list, { name: 'ÉTÉ' }), 409, 'view.error.name.taken');
    await refused(owner('PATCH', `${list}/${two.id}`, { name: 'été' }), 409, 'view.error.name.taken');
    await refused(owner('POST', `${list}/${one.id}/duplicate`, { name: 'other' }), 409, 'view.error.name.taken');
    await ok(owner('PATCH', `${list}/${one.id}`, { name: 'ÉTÉ', version: 1 }));
    await refused(owner('PATCH', `${list}/${one.id}`, { query: 'x', version: 1 }), 409, 'view.error.conflict');
    for (const { id } of [one, two]) await ok(owner('DELETE', `${list}/${id}`));
  });

  test('nobody sees or touches the views of somebody else, or of another store', async () => {
    const list = '/content/views/blog_posts';
    const mine = await ok(owner('POST', list, { name: 'Mine', query: 'visibility:hidden' }), 201);
    for (const other of [editor, elsewhere]) {
      assert.deepEqual(await names(other, list), []);
      await refused(other('PATCH', `${list}/${mine.id}`, { name: 'Theirs' }), 404, 'view.error.missing');
      await refused(other('POST', `${list}/${mine.id}/duplicate`, { name: 'Theirs' }), 404, 'view.error.missing');
      await refused(other('DELETE', `${list}/${mine.id}`), 404, 'view.error.missing');
      // The name is free for them, though it is taken for its owner.
      const theirs = await ok(other('POST', list, { name: 'Mine' }), 201);
      await ok(other('DELETE', `${list}/${theirs.id}`));
    }
    // Nor from another list of the same person.
    await refused(owner('DELETE', `/content/views/pages/${mine.id}`), 404, 'view.error.missing');
    // A type of another store has no list there.
    assert.equal((await elsewhere('GET', `/content/views/entries/${typeId}`)).status, 404);
    assert.deepEqual(await names(owner, list), ['Mine']);
    await ok(owner('DELETE', `${list}/${mine.id}`));
  });

  test('without the right to read the list there are no views of it', async () => {
    const list = '/storefront/views/url-redirects';
    assert.equal((await editor('GET', '/storefront/url-redirects')).status, 403, 'an editor does not manage redirects');
    for (const [method, path, body] of [['GET', list], ['POST', list, { name: 'No' }], ['PATCH', `${list}/x`, {}], ['DELETE', `${list}/x`]]) {
      assert.equal((await editor(method, path, body)).status, 403, method);
    }
    const nobody = await fetch(`${api.url}/2026-01${list}`);
    assert.equal(nobody.status, 401);
  });

  test('a view keeps a field of the store, and says so when the field is gone', async () => {
    const list = `/content/views/entries/${typeId}`;
    const { fields } = await ok(owner('GET', `/content/field-lists/${typeId}`));
    const token = fields[0].token;
    const made = await ok(owner('POST', list, { name: 'Soups', query: `${token}:soup status:draft`, order: `${token} asc` }), 201);
    assert.deepEqual([made.stale, made.sort], [false, { field: token, direction: 'asc' }]);
    // The order alone, the list's own again, and one the list does not know.
    const at = `${list}/${made.id}`;
    const turned = await ok(owner('PATCH', at, { order: `${token} desc` }));
    assert.deepEqual([turned.query, turned.sort], [made.query, { field: token, direction: 'desc' }]);
    assert.equal((await ok(owner('PATCH', at, { order: null }))).sort, null);
    await refused(owner('PATCH', at, { order: 'handle_secret desc' }), 422, 'view.error.filter');
    await ok(owner('PATCH', at, { order: `${token} asc` }));
    const definition = await ok(owner('GET', `/content/metaobject-definitions/${typeId}`));
    await ok(owner('PATCH', `/content/metaobject-definitions/${typeId}`, {
      version: definition.version, fields: definition.fields.map((field) => ({ ...field, filterable: false })),
    }));
    const [view] = (await ok(owner('GET', list))).views;
    assert.deepEqual([view.query, view.sort, view.stale], ['status:draft', null, true]);
    await ok(owner('DELETE', `${list}/${made.id}`));
  });

  test('fifty of one list, and then no more', async () => {
    const list = '/content/views/comments';
    const made = [];
    for (let n = 1; n <= 50; n += 1) made.push(await ok(owner('POST', list, { name: `V${n}` }), 201));
    await refused(owner('POST', list, { name: 'V51' }), 422, 'view.error.tooMany');
    await refused(owner('POST', `${list}/${made[0].id}/duplicate`, { name: 'V51' }), 422, 'view.error.tooMany');
    for (const { id } of made) await ok(owner('DELETE', `${list}/${id}`));
  });
});
