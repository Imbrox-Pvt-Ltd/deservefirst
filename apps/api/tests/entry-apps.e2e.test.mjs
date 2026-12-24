/**
 * apps/api · tests/entry-apps.e2e.test.mjs
 * What an installed app may do with entries and content types, and what it is told.
 *
 * With real apps and real tokens: the scopes a merchant agrees to are turned
 * into permissions while a request arrives, and only a request shows that.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let owner;
let receiver;
let partnerId;
const heard = [];

const ok = async (method, path, body, call = owner.admin) => {
  const answer = await call(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.status} ${JSON.stringify(answer.errors ?? answer.error)}`);
  return answer.data;
};

let made = 0;
/** An app of its own with these scopes, installed on the store the owner stands in. */
async function installed(scopes) {
  const handle = `entries-${run}-${++made}`;
  const redirectUri = `https://${handle}.example/callback`;
  const app = await ok('POST', `/partners/${partnerId}/apps`, {
    name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [redirectUri], requestedScopes: scopes,
    distribution: 'public', webhookUrl: `http://127.0.0.1:${receiver.address().port}/${handle}`,
  });
  await ok('PATCH', `/partners/${partnerId}/apps/${app.id}`, { status: 'published', version: app.version });
  const { code } = await ok('POST', '/oauth/authorize', { clientId: app.clientId, redirectUri, scopes, tokenType: 'offline' });
  const issued = await fetch(`${api.url}/2026-01/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: redirectUri }),
  }).then((response) => response.json());
  const call = async (method, path, body) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: { authorization: `Bearer ${issued.access_token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    const answer = text === '' ? {} : JSON.parse(text);
    return { status: response.status, data: answer.data, error: answer.errors?.[0] };
  };
  return { call, handle, id: app.id, told: () => heard.filter(({ path }) => path === `/${handle}`).map(({ body }) => body) };
}

const newType = () =>
  ok('POST', '/content/metaobject-definitions', {
    type: `app_${run}_${++made}`, name: 'Recipe', fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true }],
  });
const until = async (what, seconds, look) => {
  for (const end = Date.now() + seconds * 1000; ; await new Promise((resolve) => setTimeout(resolve, 500))) {
    const found = await look();
    if (found) return found;
    assert.ok(Date.now() < end, `${what} did not happen in ${seconds} s`);
  }
};

before(async () => {
  if (skip) return;
  receiver = createServer((request, response) => {
    const parts = [];
    request.on('data', (part) => parts.push(part));
    request.on('end', () => {
      heard.push({ path: request.url, body: JSON.parse(Buffer.concat(parts).toString() || '{}') });
      response.end('ok');
    });
  });
  await new Promise((resolve) => receiver.listen(0, '127.0.0.1', resolve));
  api = await startOwnApi('_eapps', { MAIL_TRANSPORT: 'memory', DF_WEBHOOK_ALLOW_LOOPBACK: 'true' });
  await forgetContentTypes(api);
  owner = await merchantOf(askerOf(api), { storeId: HERE });
  partnerId = (await ok('GET', '/partners'))[0]?.id
    ?? (await ok('POST', '/partners', { name: 'Entry Partner', payoutCurrency: 'USD' })).id;
});
after(async () => {
  receiver?.close();
  await api?.stop();
});

test('an app reads and writes only what each of its scopes says', { skip }, async () => {
  const type = await newType();
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Pie' } });
  const asks = {
    listTypes: ['GET', `/content/metaobject-definitions/${type.id}/detail`],
    changeType: ['PATCH', `/content/metaobject-definitions/${type.id}`, { version: 999, name: 'Mine' }],
    readEntry: ['GET', `/content/metaobjects/${entry.id}/detail`],
    writeEntry: ['POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Theirs' } }],
    readPage: ['GET', '/content/pages?limit=1'],
  };
  const allowed = async (scopes) => {
    const app = await installed(scopes);
    const may = [];
    for (const [name, asked] of Object.entries(asks)) {
      const { status } = await app.call(...asked);
      // 409: it was let in, and told that the version is not the one there is.
      assert.ok([200, 201, 403, 409].includes(status), `${scopes} ${name}: ${status}`);
      if (status !== 403) may.push(name);
    }
    return may;
  };
  assert.deepEqual(await allowed(['read_metaobjects']), ['readEntry']);
  assert.deepEqual(await allowed(['write_metaobjects']), ['readEntry', 'writeEntry']);
  assert.deepEqual(await allowed(['read_metaobject_definitions']), ['listTypes']);
  assert.deepEqual(await allowed(['write_metaobject_definitions']), ['listTypes', 'changeType']);
  assert.deepEqual(await allowed(['read_content']), ['listTypes', 'readEntry', 'readPage']);
  assert.deepEqual(await allowed(['read_products']), []);
  const broad = await allowed(['write_content']);
  assert.ok(broad.includes('writeEntry') && broad.includes('readPage'), `an app with the old scope still may: ${broad}`);
});

test('an app shows an entry to visitors only when it was given that right', { skip }, async () => {
  const type = await newType();
  const writer = await installed(['write_metaobjects']);
  const publisher = await installed(['write_metaobjects', 'publish_metaobjects']);
  const wanted = { definitionId: type.id, values: { name: 'Now' }, status: 'published' };
  const refused = await writer.call('POST', '/content/metaobjects', wanted);
  assert.equal(refused.status, 403);
  const draft = await ok('POST', '/content/metaobjects', { ...wanted, status: 'draft' }, writer.call);
  assert.equal((await writer.call('PATCH', `/content/metaobjects/${draft.id}`, { version: draft.version, status: 'published' })).status, 403);
  assert.equal((await writer.call('PATCH', `/content/metaobjects/${draft.id}`, { version: draft.version, status: 'published', publishedAt: '2099-01-01T00:00:00Z' })).status, 403);
  assert.equal((await ok('POST', '/content/metaobjects', wanted, publisher.call)).status, 'published');
});

test('an app changes many entries at once by the rights it has to one, and no page by them', { skip }, async () => {
  const type = await newType();
  const make = () => ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Pie' } });
  const [one, two] = [await make(), await make()];
  const page = await ok('POST', '/content/pages', { title: `Many ${run}` });
  const reader = await installed(['read_metaobjects']);
  const writer = await installed(['write_metaobjects']);
  const publisher = await installed(['write_metaobjects', 'publish_metaobjects']);
  const edit = (app, action, { id, version }, more = {}) => app.call('POST', '/content/bulk-edits', { kind: 'entry', action, items: [{ id, version }], ...more });
  const now = async ({ id }) => (await ok('GET', `/content/metaobjects/${id}/detail`)).entry;

  assert.equal((await edit(reader, 'set', one, { field: 'name', value: 'Tart' })).status, 403);
  assert.ok((await edit(writer, 'set', one, { field: 'name', value: 'Tart' })).status < 300);
  assert.equal((await now(one)).values.name, 'Tart');
  await edit(writer, 'publish', two);
  assert.equal((await now(two)).status, 'draft', 'writing is not publishing');
  await edit(publisher, 'publish', two);
  assert.equal((await now(two)).status, 'published');

  const { version } = await ok('GET', `/content/pages/${page.id}/detail`);
  assert.equal((await edit(publisher, 'hide', { id: page.id, version }, { kind: 'page' })).status, 403);
  assert.equal((await reader.call('GET', `/content/field-lists/${type.id}`)).status, 200);
  assert.equal((await reader.call('GET', '/content/field-lists/page')).status, 403);
});

test('an app is not told the names of drafts it may not read', { skip }, async () => {
  const page = await ok('POST', '/content/pages', { title: `Secret plan ${run}`, body: '<p>x</p>', status: undefined });
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `sees_${run}`, name: 'Sees', fields: [{ key: 'to', name: 'To', type: 'page_reference' }],
  });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { to: page.id } });
  const path = `/content/metaobjects/${entry.id}/detail`;
  assert.match(JSON.stringify(await ok('GET', path)), /Secret plan/);
  const app = await installed(['read_metaobjects', 'read_metaobject_definitions']);
  assert.doesNotMatch(JSON.stringify(await ok('GET', path, undefined, app.call)), /Secret plan/);
  const { csv } = await ok('GET', `/content/metaobject-definitions/${type.id}/entries/export`, undefined, app.call);
  assert.ok(csv.includes(`id:${page.id}`), csv);
});

test('an app hears of entries once they are saved, and only while it may read them', { skip }, async () => {
  const type = await newType();
  const reader = await installed(['read_metaobjects']);
  const outsider = await installed(['read_products']);
  const notices = '/apps/installations/self/webhooks';
  const EVENTS = ['created', 'updated', 'published', 'unpublished', 'deleted'].map((word) => `content.entry.${word}`);

  assert.deepEqual((await ok('GET', notices, undefined, reader.call)).map(({ eventType }) => eventType).sort(), [...EVENTS].sort());
  assert.deepEqual(await ok('GET', notices, undefined, outsider.call), []);
  assert.equal((await outsider.call('POST', notices, { eventType: EVENTS[0] })).status, 422);
  assert.equal((await reader.call('POST', notices, { eventType: 'content.definition.updated' })).status, 422);
  assert.equal((await owner.admin('GET', notices)).status, 403, 'a person has no notices of their own');
  for (const eventType of [...EVENTS, EVENTS[0]]) await ok('POST', notices, { eventType }, reader.call);

  const values = { name: 'Told' };
  const refused = await owner.admin('POST', '/content/metaobjects', { definitionId: type.id, values: {} });
  assert.equal(refused.status, 422);
  let entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values, status: 'published' });
  const patch = async (change) => { entry = await ok('PATCH', `/content/metaobjects/${entry.id}`, { version: entry.version, ...change }); };
  await patch({ status: 'draft' });
  await ok('DELETE', `/content/metaobjects/${entry.id}`);

  const eventOf = (notice) => notice.type ?? notice.eventType ?? notice.event;
  const about = (id) => reader.told().filter((notice) => JSON.stringify(notice).includes(id)).map(eventOf).sort();
  await until('five notices', 40, () => about(entry.id).length >= 5);
  assert.deepEqual(about(entry.id), [...EVENTS].sort(), 'each once, asked for twice or not');
  assert.equal(reader.told().filter((notice) => eventOf(notice) === EVENTS[0]).length, 1, 'none for the save that was refused');
  assert.equal(outsider.told().length, 0);

  const later = await ok('POST', '/content/metaobjects', {
    definitionId: type.id, values: { name: 'Later' }, status: 'published', publishedAt: new Date(Date.now() + 3000).toISOString(),
  });
  await until('its creation', 20, () => about(later.id).includes(EVENTS[0]));
  assert.ok(!about(later.id).includes('content.entry.published'), 'not before its time');
  await until('the scheduled entry', 90, () => about(later.id).includes('content.entry.published'));

  // The other store's entries are its own business.
  const before = reader.told().length;
  await ok('POST', '/auth/switch-store', { storeId: THERE });
  const theirs = await newType();
  await ok('POST', '/content/metaobjects', { definitionId: theirs.id, values: { name: 'Elsewhere' } });
  await ok('POST', '/auth/switch-store', { storeId: HERE });

  await ok('DELETE', `${notices}/${EVENTS[0]}`, undefined, reader.call);
  await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Unheard' } });
  const removed = await reader.call('DELETE', '/apps/installations/self');
  assert.ok(removed.status < 300, JSON.stringify(removed.error));
  const last = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Gone' }, status: 'published' });
  await new Promise((resolve) => setTimeout(resolve, 12_000));
  assert.equal(reader.told().filter((notice) => JSON.stringify(notice).includes(last.id)).length, 0, 'an app that is removed hears nothing');
  assert.equal(reader.told().slice(before).filter((notice) => eventOf(notice) === EVENTS[0]).length, 0);
});
