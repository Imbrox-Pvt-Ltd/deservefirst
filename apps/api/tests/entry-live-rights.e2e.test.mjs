/**
 * apps/api · tests/entry-live-rights.e2e.test.mjs
 * Nobody without the right to publish changes an entry that readers have, or
 * will have, whatever way they take.
 *
 * One table names every content route that writes and says what it does to such
 * an entry. A route that is not in it fails the first test, so that a new way in
 * cannot arrive without a decision. Over HTTP, with the ready-made author role
 * and with an app that may write entries and not publish them.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';

import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';

const US = 'seed-store-us';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;
const LATER = '2099-01-01T00:00:00.000Z';

/** What these change is not an entry. `writer-rights.e2e` has the same table for posts, pages, blogs, menus and policies, and `field-definition-rights.e2e` for their fields. */
const OTHERS = /^\S+ \/content\/(blogs|blog_posts|pages|menus|policies|comments|custom-fields|shop-fields|field-definitions|hidden-fields)(\/|$)/;

/** How somebody looks at a list, kept for that person alone, in a table of its own. */
const VIEWS = Object.fromEntries(['blog_posts', 'comments', 'entries/{typeId}', 'metaobject-definitions', 'pages'].flatMap((list) =>
  ['POST', 'POST /{viewId}/duplicate', 'PATCH /{viewId}', 'DELETE /{viewId}'].map((write) => {
    const [method, rest = ''] = write.split(' ');
    return [`${method} /content/views/${list}${rest}`, { safe: 'a saved view holds words and filters, and no entry' }];
  })));

/**
 * `tries`: each way to use the route on `entry`, which readers have or will, or
 * to give them `draft`. Every one is refused, and the store is as it was.
 * `safe`: why the route cannot do either. `own`: the test here that has it.
 */
const ROUTES = {
  ...VIEWS,
  'POST /content/metaobjects': {
    tries: ({ type }) => ({
      'made published': { body: { definitionId: type.id, values: { name: 'New' }, status: 'published' } },
      'made for later': { body: { definitionId: type.id, values: { name: 'New' }, status: 'published', publishedAt: LATER } },
    }),
  },
  'PATCH /content/metaobjects/{id}': {
    tries: ({ entry: { version }, draft }) => ({
      words: { body: { version, values: { name: 'Changed' } } },
      address: { body: { version, handle: `moved-${run}` } },
      listing: { body: { version, seo: { title: 'Changed' } } },
      'taken down': { body: { version, status: 'draft' } },
      'another day': { body: { version, status: 'published', publishedAt: '2098-01-01T00:00:00.000Z' } },
      'a draft shown': { id: draft.id, body: { version: draft.version, status: 'published' } },
      'a draft for later': { id: draft.id, body: { version: draft.version, status: 'published', publishedAt: LATER } },
    }),
  },
  'DELETE /content/metaobjects/{id}': { tries: () => ({ delete: {} }) },
  'PATCH /content/metaobjects/{id}/seo': { tries: () => ({ listing: { body: { title: 'Changed' } } }) },
  'PATCH /content/metaobjects/{id}/translations': {
    tries: () => ({ words: { body: { locale: 'fr-CA', values: { 'values.name': 'Changé' } } }, address: { body: { locale: 'fr-CA', values: { handle: 'change' } } } }),
  },
  'POST /content/metaobjects/{id}/revisions/{revisionId}/restore': { tries: () => ({ restore: { body: {} } }) },
  'POST /content/metaobjects/{id}/duplicate': { safe: 'the copy is a draft, and the entry stays as it is' },
  'POST /content/metaobjects/{id}/preview-link': { safe: 'writes nothing' },
  'POST /content/bulk-edits': { own: 'many at once' },
  'POST /content/metaobject-definitions/{id}/imports': { safe: 'reads the file and writes no entry' },
  'POST /content/entry-imports/{id}/confirm': { own: 'an import' },
  'POST /content/entry-imports/{id}/undo': { own: 'an import' },
  'POST /content/entry-imports/{id}/cancel': { safe: 'only stops what is under way' },

  // Through the type: what it says of its entries, readers see too.
  'POST /content/metaobject-definitions': { safe: 'a new type has no entries' },
  'PATCH /content/metaobject-definitions/{id}': {
    ofType: true,
    tries: ({ type: { version, settings, fields } }) => ({
      'pages off': { body: { version, settings: { ...settings, hasPages: false } } },
      address: { body: { version, settings: { ...settings, address: `moved-${run}` } } },
      'a field less': { body: { version, fields: fields.slice(0, 1) } },
    }),
  },
  'DELETE /content/metaobject-definitions/{id}': { ofType: true, tries: () => ({ delete: { query: '?entries=2' } }) },
  'DELETE /content/metaobject-definitions/{id}/hidden-fields/{key}': { own: 'a hidden field' },
  'PATCH /content/metaobject-definitions/{id}/seo': { ofType: true, tries: () => ({ listing: { body: { title: 'Changed' } } }) },
  'PATCH /content/metaobject-definitions/{id}/translations': {
    ofType: true,
    tries: () => ({ title: { body: { locale: 'fr-CA', values: { listTitle: 'Changé' } } } }),
  },
};

let api;
let owner;
const without = {};
let made = 0;

const ok = async (answer) => {
  const given = await answer;
  assert.ok(given.status < 300, JSON.stringify(given));
  return given.data;
};

/** One entry that readers have or will have, and a draft beside it. */
async function world(state) {
  const type = await ok(owner('POST', '/content/metaobject-definitions', {
    type: `held_${run}_${++made}`, name: 'Held',
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }, { key: 'note', name: 'Note', type: 'single_line_text' }],
    settings: { hasPages: true, address: `held-${run}-${made}`, listTitle: 'All held', translatable: true },
  }));
  const make = (name, more) => ok(owner('POST', '/content/metaobjects', { definitionId: type.id, values: { name, note: 'Kept' }, handle: name.toLowerCase(), ...more }));
  const entry = await make('Shown', { status: 'published', ...(state === 'scheduled' ? { publishedAt: LATER } : {}) });
  const draft = await make('Draft', {});
  const [revision] = await ok(owner('GET', `/content/metaobjects/${entry.id}/revisions`));
  return { type, entry, draft, revision };
}

/** Each way of the table, as a request on what `held` holds. */
const waysOf = (held) =>
  Object.entries(ROUTES).flatMap(([route, { tries, ofType }]) =>
    Object.entries(tries?.(held) ?? {}).map(([what, { id = ofType ? held.type.id : held.entry.id, body, query = '' }]) => {
      const [method, pattern] = route.split(' ');
      const ids = { id, revisionId: held.revision.id };
      return { name: `${route}, ${what}`, ask: (call) => call(method, pattern.replace(/\{(\w+)\}/g, (_, key) => ids[key]) + query, body) };
    }));

/** Everything a reader could be shown of the type and its entries, and what may not move with it. */
async function picture({ type, entry, draft }) {
  const [definition, listed, ...parts] = await Promise.all([
    ok(owner('GET', `/content/metaobject-definitions/${type.id}/detail`)),
    ok(owner('GET', `/content/metaobject-definitions/${type.id}/entries`)),
    ...[`metaobject-definitions/${type.id}`, `metaobjects/${entry.id}`, `metaobjects/${draft.id}`].flatMap((at) => [
      ok(owner('GET', `/content/${at}/seo`)), ok(owner('GET', `/content/${at}/translations?locale=fr-CA`)),
    ]),
  ]);
  return { definition, entries: listed.entries, parts };
}

const settled = async (call, id) => {
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200))) {
    const now = await ok(call('GET', `/content/entry-imports/${id}/detail`));
    if (!now.busy) return now;
  }
  throw new Error('the import did not finish');
};
const imported = async (call, type, csv) => {
  const { id } = await ok(call('POST', `/content/metaobject-definitions/${type.id}/imports`, { csv, fileName: 'held.csv' }));
  const seen = await settled(call, id);
  await ok(call('POST', `/content/entry-imports/${id}/confirm`, { version: seen.version }));
  return settled(call, id);
};

/** An app that may write types and entries, and publish neither. */
async function writingApp() {
  const partner = (await ok(owner('GET', '/partners')))[0] ?? await ok(owner('POST', '/partners', { name: 'Held Partner', payoutCurrency: 'USD' }));
  const handle = `held-${run}`;
  const redirectUri = `https://${handle}.example/callback`;
  const scopes = ['write_metaobjects', 'write_metaobject_definitions'];
  const app = await ok(owner('POST', `/partners/${partner.id}/apps`, {
    name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [redirectUri], requestedScopes: scopes, distribution: 'public',
  }));
  await ok(owner('PATCH', `/partners/${partner.id}/apps/${app.id}`, { status: 'published', version: app.version }));
  const { code } = await ok(owner('POST', '/oauth/authorize', { clientId: app.clientId, redirectUri, scopes, tokenType: 'offline' }));
  const send = async (path, method, headers, body) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    // An app may ask only so much in a second.
    if (response.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return send(path, method, headers, body);
    }
    const answer = await response.json();
    return { status: response.status, data: answer.data, reason: answer.errors?.[0]?.reason, token: answer.access_token };
  };
  const { token } = await send('/oauth/token', 'POST', {}, { client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: redirectUri });
  assert.ok(token, 'the app was given no token');
  return (method, path, body) => send(path, method, { authorization: `Bearer ${token}` }, body);
}

before(async () => {
  if (skip) return;
  api = await startOwnApi('_heldlive', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await owner('POST', '/auth/switch-store', { storeId: US });
  await ok(owner('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-CA'] }));
  without.author = await crowd.hire(owner, 'held-author', await crowd.readyMade(owner, 'blog-author'), [US]);
  without.app = await writingApp();
});
after(async () => api?.stop());

test('every content route that writes says what it does to an entry that readers have', () => {
  const { paths } = JSON.parse(readFileSync(new URL('../../../docs/api/openapi.json', import.meta.url), 'utf8'));
  const writes = Object.entries(paths).flatMap(([path, methods]) =>
    Object.keys(methods).filter((method) => method !== 'get').map((method) => `${method.toUpperCase()} ${path.replace(/^\/[\d-]+/, '')}`),
  ).filter((route) => / \/content\//.test(route) && !OTHERS.test(route));
  assert.deepEqual(writes.sort(), Object.keys(ROUTES).sort(), 'Decide what a new route does to a live entry, and say it in ROUTES.');
});

test('each of these ways is open to somebody who may publish, so a refusal below is about that right', { skip }, async () => {
  for (const at of waysOf(await world('live')).keys()) {
    const { name, ask } = waysOf(await world('live'))[at];
    const { status, reason } = await ask(owner);
    assert.ok(status < 300, `${name}: ${status} ${reason}`);
  }
});

describe('without the right to publish', { concurrency: 1, skip }, () => {
  for (const who of ['author', 'app']) {
    for (const state of ['live', 'scheduled']) {
      test(`the ${who} changes nothing of a ${state} entry, by any route`, async () => {
        const held = await world(state);
        const before = await picture(held);
        for (const { name, ask } of waysOf(held)) {
          const { status, reason } = await ask(without[who]);
          assert.equal(status, 403, `${name}: ${status} ${reason}`);
        }
        assert.deepEqual(await picture(held), before);
      });

      test(`many at once: the ${who} changes no ${state} entry, and shows no draft`, async () => {
        const held = await world(state);
        const before = await picture(held);
        const edit = (action, { id, version }, more = {}) =>
          without[who]('POST', '/content/bulk-edits', { kind: 'entry', action, items: [{ id, version }], ...more });
        for (const [what, answer] of Object.entries({
          set: await edit('set', held.entry, { field: 'name', value: 'Changed' }),
          hide: await edit('hide', held.entry),
          delete: await edit('delete', held.entry),
          'a draft shown': await edit('publish', held.draft),
        })) {
          assert.ok(answer.status === 403 || answer.data?.succeeded.length === 0, `${what}: ${JSON.stringify(answer)}`);
        }
        assert.deepEqual(await picture(held), before);
      });

      test(`an import: the ${who} changes no ${state} entry by a file, nor by undoing the owner’s`, async () => {
        const held = await world(state);
        const before = await picture(held);
        await imported(without[who], held.type, 'handle,name,status\nshown,Changed,\n');
        await imported(without[who], held.type, 'handle,name,status\nshown,Shown,draft\ndraft,Draft,published\n');
        assert.deepEqual(await picture(held), before);

        const theirs = await imported(owner, held.type, 'handle,name\nshown,By the owner\n');
        assert.equal(theirs.updatedRows, 1, JSON.stringify(theirs.problems));
        const now = await picture(held);
        assert.equal((await without[who]('POST', `/content/entry-imports/${theirs.id}/undo`, {})).status, 403);
        assert.deepEqual(await picture(held), now);
      });
    }

    test(`a hidden field: the ${who} erases none that published entries still hold`, async () => {
      const held = await world('live');
      const { id, version, fields } = held.type;
      await ok(owner('PATCH', `/content/metaobject-definitions/${id}`, { version, fields: fields.slice(0, 1) }));
      const hidden = () => ok(owner('GET', `/content/metaobject-definitions/${id}/hidden-fields`));
      const before = await hidden();
      assert.equal(before.length, 1);
      const answer = await without[who]('DELETE', `/content/metaobject-definitions/${id}/hidden-fields/note?records=${before[0].records}`);
      assert.equal(answer.status, 403, JSON.stringify(answer));
      assert.deepEqual(await hidden(), before);
    });
  }
});
