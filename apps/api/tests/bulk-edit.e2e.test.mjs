/**
 * apps/api · tests/bulk-edit.e2e.test.mjs
 * One change to many entries, posts and pages over HTTP: each item by its own
 * permission and version, and lists that follow at once.
 *
 * With a colleague who really holds the author role, because the rule is made
 * of what the session grants and what the service asks for.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const PASSWORD = 'a-perfectly-fine-passphrase';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let owner;
let elsewhere;
let author;

const ask = async (cookie, method, path, body) => {
  const response = await fetch(`${api.url}/2026-01${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json();
  return {
    status: response.status,
    data: answer.data,
    error: answer.errors?.[0],
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};

const signIn = async (email, storeId) => {
  const { cookie } = await ask(null, 'POST', '/auth/login', { email, password: PASSWORD });
  const call = (method, path, body) => ask(cookie, method, path, body);
  assert.equal((await call('POST', '/auth/switch-store', { storeId })).status, 200);
  return call;
};

const ok = async (call, ...asked) => {
  const answer = await call(...asked);
  assert.ok(answer.status < 300, `${asked[0]} ${asked[1]}: ${JSON.stringify(answer.error)}`);
  return answer.data;
};

const inviteAuthor = async () => {
  const email = `bulk-author-${run}@staff.test`;
  const { roles } = await ok(owner, 'GET', '/auth/organization/users');
  const role = roles.find(({ preset }) => preset === 'blog-author');
  await ok(owner, 'POST', '/auth/organization/invitations', { email, roleId: role.id, storeIds: [HERE] });
  const { messages } = await ok(owner, 'GET', '/dev/mail?limit=100');
  const mail = messages.find(({ to }) => JSON.stringify(to).includes(email));
  const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(mail))[1];
  await ok((...asked) => ask(null, ...asked), 'POST', '/auth/invitations/accept', {
    token, password: PASSWORD, firstName: 'Ada', lastName: 'Writer', locale: 'en',
  });
  return signIn(email, HERE);
};

let made = 0;
const newType = () =>
  ok(owner, 'POST', '/content/metaobject-definitions', {
    type: `b_${run}_${++made}`, name: 'Recipe',
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text', filterable: true },
      { key: 'stars', name: 'Stars', type: 'integer', filterable: true },
      { key: 'sku', name: 'Number', type: 'single_line_text', filterable: true, uniqueValues: true },
      { key: 'note', name: 'Note', type: 'multi_line_text' },
    ],
  });
const newEntry = (definitionId, values, more = {}) => ok(owner, 'POST', '/content/metaobjects', { definitionId, values, ...more });
const seen = ({ id, version }) => ({ id, version });
const bulk = (call, kind, action, items, more = {}) => call('POST', '/content/bulk-edits', { kind, action, items: items.map(seen), ...more });
const listed = async (typeId, address = '') => {
  const { entries, matching } = await ok(owner, 'GET', `/content/metaobject-definitions/${typeId}/entries?total=true&${address}`);
  return { names: entries.map(({ values }) => values.name).sort(), entries, matching };
};
const stars = (value) => `query=${encodeURIComponent(`values.stars:${value}`)}`;

before(async () => {
  if (skip) return;
  api = await startOwnApi('_bulk', { MAIL_TRANSPORT: 'memory' });
  owner = await signIn('dev@acme.test', HERE);
  elsewhere = await signIn('dev@acme.test', THERE);
  author = await inviteAuthor();
});
after(() => api?.stop());

test('a field is set on many entries, and what could not be is told one by one', { skip }, async () => {
  const type = await newType();
  const entries = [];
  for (const name of ['A', 'B', 'C']) entries.push(await newEntry(type.id, { name, stars: 1, sku: name, note: 'Kept' }));
  await ok(owner, 'PATCH', `/content/metaobjects/${entries[1].id}`, { version: 1, values: { ...entries[1].values, name: 'B2' } });

  const { succeeded, failed } = await ok(...[owner, 'POST', '/content/bulk-edits', {
    kind: 'entry', action: 'set', field: 'stars', value: 5, items: [...entries.map(seen), { id: 'nobody', version: 1 }],
  }]);
  assert.deepEqual(succeeded.sort(), [entries[0].id, entries[2].id].sort());
  assert.deepEqual(failed.map(({ id, reason }) => [id, reason]), [[entries[1].id, 'content.error.changedSince'], ['nobody', 'content.error.gone']]);
  // Deleting asks for no version anywhere else; here it is what somebody saw, or nothing.
  const unseen = (await bulk(owner, 'entry', 'delete', [entries[1]])).data;
  assert.deepEqual([unseen.succeeded, unseen.failed[0].reason], [[], 'content.error.changedSince']);
  const five = await listed(type.id, stars(5));
  assert.deepEqual([five.names, five.matching], [['A', 'C'], 2]);
  assert.deepEqual(five.entries.map(({ values }) => values.note), ['Kept', 'Kept']);

  // One value for all of them, in a field where each needs its own: the first has it.
  const now = (await listed(type.id)).entries;
  const same = (await bulk(owner, 'entry', 'set', now, { field: 'sku', value: 'one' })).data;
  assert.equal(same.succeeded.length, 1);
  assert.deepEqual(same.failed.map(({ reason, params }) => [reason, params.field]), Array(2).fill(['content.error.valueTaken', 'Number']));

  const wrong = (await bulk(owner, 'entry', 'set', now, { field: 'stars', value: 'many' })).data;
  assert.equal(wrong.succeeded.length, 0);
  assert.deepEqual((await listed(type.id, stars(5))).names, ['A', 'C']);
  const emptied = (await listed(type.id, stars(5))).entries;
  assert.equal((await bulk(owner, 'entry', 'set', emptied, { field: 'stars', value: null })).data.succeeded.length, 2);
  assert.deepEqual((await listed(type.id, stars('!*'))).names, ['A', 'C']);
});

test('an author changes fields and deletes, and decides nothing that readers see', { skip }, async () => {
  const type = await newType();
  const draft = await newEntry(type.id, { name: 'Draft' });
  const live = await newEntry(type.id, { name: 'Live' }, { status: 'published' });
  const page = await ok(owner, 'POST', '/content/pages', { title: `Bulk ${run}`, body: 'x' });
  const blog = await ok(owner, 'POST', '/content/blogs', { title: `Author ${run}` });
  const post = await ok(owner, 'POST', '/content/blog_posts', { blogId: blog.id, title: `Bulk ${run}`, body: 'x' });

  const reasonFor = async (kind, action, item, more) => {
    const { data } = await bulk(author, kind, action, [item], more);
    assert.deepEqual(data.succeeded, [], `${action} a ${kind}`);
    return data.failed[0].reason;
  };
  for (const [kind, item] of [['entry', draft], ['page', page], ['article', post]]) {
    assert.equal(await reasonFor(kind, 'publish', item), 'access.denied.permissionMissing', kind);
  }
  // What readers see, or will by itself, stays as it is: field, visibility and all.
  const soon = new Date(Date.now() + 86_400_000).toISOString();
  const waiting = await newEntry(type.id, { name: 'Waiting' }, { status: 'published', publishedAt: soon });
  for (const [item, reason] of [[live, 'content.live.live'], [waiting, 'content.live.scheduled']]) {
    for (const action of ['set', 'hide', 'delete']) {
      // Not a word about the value: it is not for them to try.
      assert.equal(await reasonFor('entry', action, item, { field: 'stars', value: 'many' }), reason, action);
    }
  }
  assert.deepEqual((await listed(type.id, 'query=status:published')).names, ['Live', 'Waiting']);
  assert.equal((await ok(owner, 'GET', `/content/metaobjects/${waiting.id}`)).version, waiting.version);
  await ok(owner, 'DELETE', `/content/metaobjects/${waiting.id}`);

  assert.equal((await bulk(author, 'entry', 'set', [draft], { field: 'stars', value: 2 })).data.succeeded.length, 1);
  for (const [kind, item] of [['page', page], ['article', post]]) {
    assert.deepEqual(await ok(owner, 'POST', '/content/bulk-edits', { kind, action: 'publish', items: [seen(item)] }), { succeeded: [item.id], failed: [] });
  }
  for (const [kind, item] of [['page', page], ['article', post]]) {
    const shown = { id: item.id, version: (await ok(owner, 'GET', kind === 'page' ? `/content/pages/${item.id}` : `/content/blog_posts/${item.id}`)).version };
    // Showing and hiding a page has its own refusal: it takes the right whatever the page is.
    const hide = kind === 'page' ? 'access.denied.permissionMissing' : 'content.live.live';
    for (const [action, reason] of [['set', 'content.live.live'], ['hide', hide], ['delete', 'content.live.live']]) {
      assert.equal(await reasonFor(kind, action, shown, { field: 'custom.none', value: 'x' }), reason, `${action} a ${kind}`);
    }
  }
  const all = (await listed(type.id)).entries;
  assert.equal((await bulk(owner, 'entry', 'publish', all)).data.succeeded.length, 2);
  assert.deepEqual((await listed(type.id, 'query=status:published')).names, ['Draft', 'Live']);
  assert.equal((await bulk(owner, 'entry', 'hide', (await listed(type.id)).entries)).data.succeeded.length, 2);
  assert.equal((await bulk(author, 'entry', 'delete', (await listed(type.id)).entries)).data.succeeded.length, 2);
  assert.equal((await listed(type.id)).matching, 0);
});

test('one request, several rights: a live item is refused and the drafts are saved', { skip }, async () => {
  const type = await newType();
  const drafts = [await newEntry(type.id, { name: 'One' }), await newEntry(type.id, { name: 'Two' })];
  const live = await newEntry(type.id, { name: 'Live' }, { status: 'published' });
  const { succeeded, failed } = (await bulk(author, 'entry', 'set', [drafts[0], live, drafts[1]], { field: 'stars', value: 4 })).data;
  assert.deepEqual(succeeded, drafts.map(({ id }) => id));
  assert.deepEqual(failed.map(({ id, reason }) => [id, reason]), [[live.id, 'content.live.live']]);
  assert.deepEqual((await listed(type.id, stars(4))).names, ['One', 'Two']);
});

test('posts and pages: a field that filters lists, and one that must differ', { skip }, async () => {
  const blog = await ok(owner, 'POST', '/content/blogs', { title: `Bulk ${run}` });
  for (const [owns, kind, address, create] of [
    ['article', 'article', '/content/blog_posts', (body) => ok(owner, 'POST', '/content/blog_posts', { blogId: blog.id, ...body })],
    ['page', 'page', '/content/pages', (body) => ok(owner, 'POST', '/content/pages', { body: 'x', ...body })],
  ]) {
    const key = `n${run}`;
    const define = (field) => ok(owner, 'POST', '/content/field-definitions', { owner: owns, namespace: 'custom', ...field });
    await define({ key, name: 'Level', type: 'integer', filterable: true });
    await define({ key: `u${run}`, name: 'Code', type: 'single_line_text', filterable: true, uniqueValues: true });
    const level = (value) => ({ [`custom.${key}`]: value });
    const items = [];
    for (const at of [1, 2, 3]) items.push(await create({ title: `${owns} ${run} ${at}`, fields: level(at) }));
    const list = async (query) => {
      const answer = await ok(owner, 'GET', `${address}?query=${encodeURIComponent(query)}&total=true`);
      return answer.map(({ title }) => title.split(' ').at(-1)).sort();
    };
    const token = `fields.custom.${key}`;
    // A definition made just now is built in the background, and the list says so until it is.
    for (const until = Date.now() + 90_000; !(await ok(owner, 'GET', `/content/field-lists/${owns}`)).ready; ) {
      assert.ok(Date.now() < until, 'the list was never ready');
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    assert.deepEqual(await list(`${token}:>=2`), ['2', '3'], owns);
    const { succeeded } = (await bulk(owner, kind, 'set', items, { field: `custom.${key}`, value: 7 })).data;
    assert.equal(succeeded.length, 3);
    assert.deepEqual(await list(`${token}:7`), ['1', '2', '3']);

    const now = [];
    for (const { id } of items) now.push(await ok(owner, 'GET', `${address}/${id}`));
    const same = (await bulk(owner, kind, 'set', now, { field: `custom.u${run}`, value: 'one' })).data;
    assert.equal(same.succeeded.length, 1, owns);
    assert.deepEqual(same.failed.map(({ reason }) => reason), Array(2).fill('content.error.valueTaken'));
  }
});

test('another store changes nothing here and learns nothing', { skip }, async () => {
  const type = await newType();
  const entry = await newEntry(type.id, { name: 'Ours', stars: 1 });
  for (const action of ['set', 'publish', 'hide', 'delete']) {
    const { succeeded, failed } = (await bulk(elsewhere, 'entry', action, [entry], { field: 'stars', value: 9 })).data;
    assert.deepEqual([succeeded, failed.map(({ reason }) => reason)], [[], ['content.error.gone']]);
  }
  assert.equal((await elsewhere('GET', `/content/field-lists/${type.id}`)).status, 404);
  assert.equal((await elsewhere('GET', `/content/metaobject-definitions/${type.id}/entries?${stars(1)}`)).status, 404);
  assert.deepEqual((await listed(type.id, stars(1))).names, ['Ours']);
});

test('250 at a time, and only what the list knows', { skip }, async () => {
  const items = Array.from({ length: 251 }, (_, at) => ({ id: `x${at}`, version: 1 }));
  assert.equal((await bulk(owner, 'entry', 'hide', items)).status, 422);
  assert.equal((await bulk(owner, 'entry', 'hide', items.slice(1))).data.failed.length, 250);
  for (const [body, reason] of [
    [{ kind: 'entry', action: 'set', items: [] }, 'content.error.bulkField'],
    [{ kind: 'blog', action: 'hide', items: [] }, 'content.error.bulkAction'],
    [{ kind: 'entry', action: 'erase', items: [] }, 'content.error.bulkAction'],
    [{ kind: 'entry', action: 'hide', items: [{ id: 'x' }] }, 'content.list.invalid'],
    [{ kind: 'entry', action: 'hide' }, 'content.list.invalid'],
  ]) {
    const refused = await owner('POST', '/content/bulk-edits', body);
    assert.deepEqual([refused.status, refused.error.reason], [422, reason], JSON.stringify(body));
  }
  const type = await newType();
  const state = await ok(owner, 'GET', `/content/field-lists/${type.id}`);
  assert.deepEqual([state.ready, state.fields.map(({ token }) => token)], [true, ['values.name', 'values.stars', 'values.sku']]);
  const unknown = await owner('GET', `/content/metaobject-definitions/${type.id}/entries?query=${encodeURIComponent('values.note:x')}`);
  assert.ok(unknown.status >= 400 && unknown.status < 500, String(unknown.status));
});
