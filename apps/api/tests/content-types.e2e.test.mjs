/**
 * apps/api · tests/content-types.e2e.test.mjs
 * Content types and entries over HTTP: who may show one, what a visitor then
 * reads, how a long list is paged, and what deleting takes with it.
 *
 * With a colleague who really holds the author role, because the rule is made
 * of what the session grants and what the service asks for.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { entriesOf, entryAt, typeAt, typeNamed } from '../dist/storefront/infrastructure/sql-content-types.js';
import { publishedEntries } from '../dist/storefront/infrastructure/sql-custom-data.js';
import { inviteAuthor, inviteWith } from './colleagues.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const PASSWORD = 'a-perfectly-fine-passphrase';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let pool;
let query;
let owner;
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

let made = 0;
const newType = (more = {}, call = owner) =>
  ok(call, 'POST', '/content/metaobject-definitions', {
    type: `t_${run}_${++made}`, name: 'Recipe',
    fields: ['name', 'note'].map((key) => ({ key, name: key, type: 'single_line_text' })),
    ...more,
  });
const newEntry = (definitionId, name, more = {}, call = owner) =>
  ok(call, 'POST', '/content/metaobjects', { definitionId, values: { name }, ...more });

before(async () => {
  if (skip) return;
  api = await startOwnApi('_ctypes', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  pool = await createMysqlPool(api.database);
  query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
  owner = await signIn('dev@acme.test', HERE);
  const { email } = await inviteAuthor(owner, { ask: (method, path, body, call) => ok(call, method, path, body), storeId: HERE, run });
  author = await signIn(email, HERE);
});

after(async () => {
  await pool?.end();
  await api?.stop();
});

test('an author writes an entry and only an editor shows it to visitors', { skip }, async () => {
  const type = await newType();
  const seen = async (id) => (await publishedEntries(query, HERE, [id])).length === 1;
  const refused = await author('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Pie' }, status: 'published' });
  assert.equal(refused.status, 403);

  const entry = await newEntry(type.id, 'Pie', {}, author);
  assert.equal(entry.status, 'draft');
  const path = `/content/metaobjects/${entry.id}`;
  const answer = await author('PATCH', path, { version: entry.version, status: 'published' });
  assert.deepEqual([answer.status, answer.error.reason], [403, 'access.denied.permissionMissing']);
  assert.equal(await seen(entry.id), false);

  const live = await ok(owner, 'PATCH', path, { version: entry.version, status: 'published' });
  assert.equal(await seen(entry.id), true);
  assert.equal((await author('PATCH', path, { version: live.version, status: 'draft' })).status, 403);
  const reworded = { version: live.version, values: { name: 'Better pie' } };
  const kept = await author('PATCH', path, reworded);
  assert.deepEqual([kept.status, kept.error.reason], [403, 'content.live.live']);
  await ok(owner, 'PATCH', path, reworded);
  assert.equal(await seen(entry.id), true);
});

test('a visitor reads what is published, due and open to themes, and nothing else', { skip }, async () => {
  const address = `recipes-${run}`;
  const type = await newType({ settings: { hasPages: true, address } });
  const names = [];
  for (const [name, publishedAt] of [['Old', '2026-01-01T00:00:00Z'], ['New', '2026-02-01T00:00:00Z'], ['Planned', '2099-01-01T00:00:00Z']]) {
    names.push(await newEntry(type.id, name, { status: 'published', publishedAt }));
  }
  await newEntry(type.id, 'Draft');

  const found = await typeAt(query, HERE, address);
  assert.deepEqual([found.id, found.settings.address], [type.id, address]);
  assert.equal(await typeAt(query, THERE, address), null);
  const list = async (order, more = {}) => {
    const { entries, total } = await entriesOf(query, HERE, type.id, { order, limit: 10, offset: 0, ...more });
    return [entries.map(({ name }) => name), total];
  };
  assert.deepEqual(await list('newest'), [['New', 'Old'], 2]);
  assert.deepEqual(await list('oldest'), [['Old', 'New'], 2]);
  assert.deepEqual(await list('name', { limit: 1, offset: 1 }), [['Old'], 2]);
  assert.equal((await entriesOf(query, THERE, type.id, { order: 'name', limit: 10, offset: 0 })).total, 0);

  assert.equal((await entryAt(query, HERE, type.id, names[0].handle)).name, 'Old');
  assert.equal(await entryAt(query, HERE, type.id, names[2].handle), null);
  assert.equal(await entryAt(query, THERE, type.id, names[0].handle), null);

  const path = `/content/metaobject-definitions/${type.id}`;
  const noPages = await ok(owner, 'PATCH', path, { version: type.version, settings: { hasPages: false } });
  assert.equal(noPages.settings.address, address);
  assert.equal(await typeAt(query, HERE, address), null);
  assert.equal((await typeNamed(query, HERE, type.type)).id, type.id);
  await ok(owner, 'PATCH', path, { version: noPages.version, settings: { onStorefront: false } });
  assert.equal(await typeNamed(query, HERE, type.type), null);
  assert.deepEqual(await publishedEntries(query, HERE, [names[0].id]), []);
});

test('a type is found by its key as by its id, as the addresses of its screens name it', { skip }, async () => {
  const type = await newType();
  for (const name of [type.type, type.id]) {
    assert.equal((await ok(owner, 'GET', `/content/metaobject-definitions/${name}/detail`)).id, type.id);
  }
  assert.equal((await owner('GET', '/content/metaobject-definitions/no_such_type/detail')).status, 404);
});

test('a type’s entries are paged, and it says how many there are', { skip }, async () => {
  const type = await newType();
  for (const name of ['A', 'B', 'C']) await newEntry(type.id, name);
  const path = `/content/metaobject-definitions/${type.id}/entries?limit=2`;
  const first = await ok(owner, 'GET', path);
  assert.deepEqual([first.entries.length, first.total, first.pageInfo.hasNextPage], [2, 3, true]);
  const second = await ok(owner, 'GET', `${path}&after=${encodeURIComponent(first.pageInfo.endCursor)}`);
  assert.deepEqual([second.entries.length, second.pageInfo.hasNextPage], [1, false]);
  const names = [...first.entries, ...second.entries].map(({ displayName }) => displayName).sort();
  assert.deepEqual(names, ['A', 'B', 'C']);
});

test('two types may each have an entry of the same address', { skip }, async () => {
  const [one, two] = [await newType(), await newType()];
  const handles = [await newEntry(one.id, 'Summer'), await newEntry(two.id, 'Summer'), await newEntry(two.id, 'Summer')].map(({ handle }) => handle);
  assert.deepEqual(handles, ['summer', 'summer', 'summer-2']);
});

test('a removed field keeps its values out of sight, and brings them back', { skip }, async () => {
  const type = await newType();
  const entry = await newEntry(type.id, 'Pie', { values: { name: 'Pie', note: 'Kept' } });
  const path = `/content/metaobject-definitions/${type.id}`;
  const without = await ok(owner, 'PATCH', path, { version: type.version, fields: [type.fields[0]] });
  const read = async () => (await ok(owner, 'GET', `/content/metaobjects/${entry.id}/detail`)).entry;
  const hidden = await read();
  assert.deepEqual(hidden.values, { name: 'Pie' });
  await ok(owner, 'PATCH', `/content/metaobjects/${entry.id}`, { version: hidden.version, values: { name: 'Pies' } });
  await ok(owner, 'PATCH', path, { version: without.version, fields: type.fields });
  assert.deepEqual((await read()).values, { name: 'Pies', note: 'Kept' });
});

test('deleting frees the names, needs the right count, and reaches no other store', { skip }, async () => {
  const address = `gone-${run}`;
  const key = `gone_${run}`;
  const type = await newType({ type: key, settings: { hasPages: true, address } });
  const entry = await newEntry(type.id, 'Pie', { status: 'published' });
  const elsewhere = await signIn('dev@acme.test', THERE);
  for (const path of [`/content/metaobjects/${entry.id}`, `/content/metaobject-definitions/${type.id}?entries=1`]) {
    assert.equal((await elsewhere('DELETE', path)).status, 404);
  }
  const path = `/content/metaobject-definitions/${type.id}`;
  assert.equal((await author('DELETE', `${path}?entries=1`)).status, 403);
  for (const asked of [path, `${path}?entries=0`]) {
    const refused = await owner('DELETE', asked);
    assert.deepEqual([refused.status, refused.error.reason, refused.error.params.count], [422, 'content.error.typeInUse', 1]);
  }

  assert.equal((await author('DELETE', `/content/metaobjects/${entry.id}`)).error.reason, 'content.live.live');
  await ok(owner, 'DELETE', `/content/metaobjects/${entry.id}`);
  assert.deepEqual(await publishedEntries(query, HERE, [entry.id]), []);
  assert.equal((await newEntry(type.id, 'Pie')).handle, entry.handle);

  await ok(owner, 'DELETE', `${path}?entries=1`);
  assert.equal((await owner('GET', `${path}/detail`)).status, 404);
  assert.equal((await newType({ type: key, settings: { hasPages: true, address } })).settings.address, address);
});

test('an author prepares an entry’s page, and what belongs to the type is not theirs', { skip }, async () => {
  const type = await newType({ settings: { hasPages: true, address: `own-${run}` } });
  const entry = await newEntry(type.id, 'Prepared', {}, author);
  const entryPath = `/content/metaobjects/${entry.id}`;
  const typePath = `/content/metaobject-definitions/${type.id}`;
  const seo = { title: 'Prepared for searching' };

  assert.match((await ok(author, 'POST', `${entryPath}/preview-link`, {})).url, /\/pages\/own-/);
  await ok(author, 'PATCH', `${entryPath}/seo`, seo);
  for (const path of [`${typePath}/seo`, `${typePath}/translations`]) {
    assert.equal((await author('GET', path)).status, 200, path);
    assert.equal((await author('PATCH', path, { locale: 'fr', values: {}, ...seo })).status, 403, path);
  }
  const elsewhere = await signIn('dev@acme.test', THERE);
  for (const [method, path, body] of [
    ['POST', `${entryPath}/preview-link`, {}], ['GET', `${entryPath}/seo`], ['PATCH', `${entryPath}/seo`, seo],
    ['GET', `${entryPath}/translations`], ['GET', `${typePath}/seo`], ['PATCH', `${typePath}/seo`, seo], ['GET', `${typePath}/translations`],
  ]) assert.equal((await elsewhere(method, path, body)).status, 404, `${method} ${path}`);
});

test('somebody who manages types and may not publish leaves alone what visitors see of one', { skip }, async () => {
  const role = await ok(owner, 'POST', '/auth/organization/roles', {
    name: `Types ${run}`, permissions: ['store.read', 'content.read', 'content.manage', 'content.definitions.manage'],
  });
  const people = { ask: (method, path, body, call) => ok(call, method, path, body), storeId: HERE, run, as: 'types', everywhere: true };
  const manager = await signIn((await inviteWith(owner, role.id, people)).email, HERE);

  const field = (key, more = {}) => ({ key, name: key, type: 'single_line_text', ...more });
  for (const [when, reason] of [[{}, 'content.live.always'], [{ publishedAt: '2099-01-01T00:00:00Z' }, 'content.live.scheduled']]) {
    const type = await newType({ fields: ['name', 'note', 'old'].map((key) => field(key)), settings: { hasPages: true, onStorefront: true, address: `held-${run}-${made}` } }, manager);
    const path = `/content/metaobject-definitions/${type.id}`;
    const read = async () => ok(owner, 'GET', `${path}/detail`);
    const change = async (patch, call = manager) => call('PATCH', path, { version: (await read()).version, ...patch });
    const entry = await newEntry(type.id, 'Pie', { values: { name: 'Pie', note: 'n', old: 'x' } }, manager);
    // Drafts alone: the type is theirs to change.
    await ok(manager, 'PATCH', path, { version: 1, settings: { listTitle: 'Dishes' } });
    assert.equal((await ok(manager, 'GET', `${path}/entries`)).reach, 'draft');
    await ok(owner, 'PATCH', `/content/metaobjects/${entry.id}`, { version: 1, status: 'published', ...when });
    const kept = [field('name'), field('note')];
    assert.equal((await change({ fields: kept }, owner)).status, 200);
    assert.equal((await ok(manager, 'GET', `${path}/entries`)).reach, reason.endsWith('always') ? 'live' : 'scheduled');

    const before = await read();
    const refusals = [
      ...[
        { settings: { hasPages: false } }, { settings: { onStorefront: false } }, { settings: { address: `moved-${run}` } },
        { settings: { listTemplateSuffix: 'wide' } }, { name: 'Dish' },
        { fields: [field('name')] }, { fields: [field('name'), field('note', { type: 'multi_line_text' })] },
        { fields: [...kept, field('old', { type: 'multi_line_text' })] }, { fields: [...kept, field('old')] },
      ].map((patch) => ['PATCH', path, { version: before.version, ...patch }]),
      ['DELETE', `${path}?entries=1`], ['DELETE', `${path}/hidden-fields/old?records=1`],
      ['PATCH', `${path}/seo`, { title: 'Dishes' }],
      ['PATCH', `${path}/translations`, { locale: 'fr', values: { listTitle: 'Plats' } }],
    ];
    for (const asked of refusals) {
      const answer = await manager(...asked);
      assert.deepEqual([answer.status, answer.error?.reason], [403, reason], JSON.stringify(asked));
    }
    assert.deepEqual(await read(), before);

    // Turned off by somebody who may publish, it is not theirs to turn on either.
    for (const off of [{ hasPages: false }, { onStorefront: false }]) {
      const [name] = Object.keys(off);
      assert.equal((await change({ settings: off }, owner)).status, 200);
      const on = await change({ settings: { [name]: true } });
      assert.deepEqual([on.status, on.error?.reason], [403, reason], name);
      assert.equal((await change({ settings: { [name]: true } }, owner)).status, 200);
    }

    // What leaves the published entries as they are needs no more than the one permission.
    const free = await change({ fields: [field('note', { description: 'Hint' }), field('name', { rules: { maxLength: 90 } }), field('extra')] });
    assert.equal(free.status, 200, JSON.stringify(free.error));
    // No entry holds anything in this one, so putting it back shows nobody anything.
    assert.equal((await change({ fields: kept }, owner)).status, 200);
    assert.equal((await change({ fields: [...kept, field('extra')] })).status, 200);

    assert.equal((await change({ fields: [field('name'), field('note', { type: 'multi_line_text' })] }, owner)).status, 200);
    await ok(owner, 'DELETE', `${path}/hidden-fields/old?records=1`);
    await ok(owner, 'DELETE', `${path}?entries=1`);
  }
});
