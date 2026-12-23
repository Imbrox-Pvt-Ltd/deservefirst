/**
 * apps/api · tests/entry-addresses.e2e.test.mjs
 * Where entries and types live, over HTTP: two things never share an address,
 * a renamed one leaves its old address working, an entry with a date appears
 * on it, and one nobody can see yet is previewed by a signed link only.
 *
 * Ten thousand entries are moved by the class the job runs, stopped halfway.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool, MysqlExecutor } from '../dist/core/database/mysql-executor.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { EntryAddressMoves } from '../dist/storefront/infrastructure/entry-address-moves.js';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const here = 'acme-us.localhost';
const there = 'acme-in.localhost';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let pool;
let ask;
let owner;

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const refused = async (reason, method, path, body) => {
  const { status, errors } = await owner.admin(method, path, body);
  assert.deepEqual([status, errors?.[0].reason], [422, reason]);
};
const visit = (path, host = here) => ask(host, path);
const sentTo = async (path) => {
  const { status, headers } = await visit(path);
  return [status, headers.location && new URL(headers.location, 'http://x').pathname];
};
const sql = async (text, values = []) => (await pool.query(text, values))[0];

const typeOf = (address, settings = {}) =>
  ok('POST', '/content/metaobject-definitions', {
    type: address.replaceAll('-', '_'), name: `Type ${address}`,
    fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }, { key: 'text', name: 'Text', type: 'rich_text' }],
    settings: { hasPages: true, address, ...settings },
  });
const patchType = async (id, change) => {
  const { version } = await ok('GET', `/content/metaobject-definitions/${id}/detail`);
  return ok('PATCH', `/content/metaobject-definitions/${id}`, { version, ...change });
};
const entryOf = (type, name, more = {}) =>
  ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name }, status: 'published', ...more });
const patchEntry = async (id, change) => {
  const { entry } = await ok('GET', `/content/metaobjects/${id}/detail`);
  return ok('PATCH', `/content/metaobjects/${id}`, { version: entry.version, ...change });
};
/** Entries by the thousand, which the API would take minutes to write one by one. */
const manyIn = async (type, count) => {
  for (let from = 0; from < count; from += 1000) {
    const rows = Array.from({ length: Math.min(1000, count - from) }, (_, at) => {
      const n = String(from + at).padStart(5, '0');
      return [`${type.id.slice(0, 20)}-${n}`, HERE, `n${n}`, type.id, `{"name":"N${n}"}`, 'published', '2026-01-01 00:00:00', '2026-01-01 00:00:00', 1];
    });
    await sql('INSERT INTO metaobject_entries (id, store_id, handle, definition_id, `values`, status, published_at, announced_at, version) VALUES ?', [rows]);
  }
};
const rulesFrom = async (address) =>
  Number((await sql('SELECT COUNT(DISTINCT path) AS n FROM url_redirects WHERE deleted_at IS NULL AND store_id = ? AND path LIKE ?', [HERE, `/pages/${address}/%`]))[0].n);

before(async () => {
  if (skip) return;
  api = await startOwnApi('_eaddr', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  pool = await createMysqlPool(api.database);
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: HERE });
  for (const storeId of ['seed-store-in', HERE]) {
    await ok('POST', '/auth/switch-store', { storeId });
    await ok('PUT', '/storefront/access', { state: 'open' });
  }
  await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
});
after(async () => { await pool?.end(); await api?.stop(); });

test('a page, a translation of one and a type never share an address', { skip }, async () => {
  const [a, b, c] = ['a', 'b', 'c'].map((letter) => `clash-${letter}-${run}`);
  await ok('POST', '/content/pages', { title: 'Mine', handle: a });
  await refused('content.error.typeAddressTaken', 'POST', '/content/metaobject-definitions', {
    type: `x_${run}`, name: 'X', fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }], settings: { hasPages: true, address: a },
  });
  const page = await ok('POST', '/content/pages', { title: 'French', handle: `f-${run}` });
  await ok('PATCH', `/content/pages/${page.id}/translations`, { locale: 'fr-FR', values: { handle: b } });
  const type = await typeOf(c);
  await refused('content.error.typeAddressTaken', 'PATCH', `/content/metaobject-definitions/${type.id}`, { version: type.version, settings: { address: b } });
  await refused('content.error.handleReserved', 'PATCH', `/content/metaobject-definitions/${type.id}`, { version: type.version, settings: { address: 'cart' } });

  assert.equal((await ok('POST', '/content/pages', { title: 'Late', handle: c })).handle, `${c}-2`);
  const { version } = await ok('GET', `/content/pages/${page.id}/detail`);
  assert.equal((await ok('PATCH', `/content/pages/${page.id}`, { version, handle: c })).handle, `${c}-3`);
  await refused('content.error.pageAddressTaken', 'PATCH', `/content/pages/${page.id}/translations`, { locale: 'fr-FR', values: { handle: c } });
});

test('a renamed entry is found at its old address, unless that was declined', { skip }, async () => {
  const type = await typeOf(`move-${run}`);
  const one = await entryOf(type, 'Old name');
  await ok('PATCH', `/content/metaobjects/${one.id}/translations`, { locale: 'fr-FR', values: { handle: 'Vieux Nom', 'values.name': 'Vieux nom' } });
  const at = (handle) => `/pages/move-${run}/${handle}`;
  assert.match((await visit(`/fr-fr${at('vieux-nom')}`)).body, /Vieux nom/);

  await patchEntry(one.id, { handle: 'New name' });
  assert.deepEqual(await sentTo(at('old-name')), [301, at('new-name')]);
  assert.equal((await visit(at('new-name'))).status, 200);
  await ok('PATCH', `/content/metaobjects/${one.id}/translations`, { locale: 'fr-FR', values: { handle: 'nouveau-nom' } });
  assert.deepEqual(await sentTo(`/fr-fr${at('vieux-nom')}`), [301, `/fr-fr${at('nouveau-nom')}`]);

  await patchEntry(one.id, { handle: 'third', createRedirect: false });
  assert.equal((await visit(at('new-name'))).status, 404);
  const draft = await entryOf(type, 'Never seen', { status: 'draft' });
  await patchEntry(draft.id, { handle: 'still-unseen' });
  assert.equal(await rulesFrom(`move-${run}`), 1);
  // Somebody else there now: a live page wins over a redirect.
  await entryOf(type, 'Old name');
  assert.equal((await visit(at('old-name'))).status, 200);
});

test('a renamed type takes its list, its feed and its entries along, and back', { skip }, async () => {
  const [from, to] = [`was-${run}`, `now-${run}`];
  const type = await typeOf(from);
  await entryOf(type, 'One');
  await patchType(type.id, { settings: { address: to } });
  assert.deepEqual(await sentTo(`/pages/${from}`), [301, `/pages/${to}`]);
  assert.deepEqual(await sentTo(`/pages/${from}/one`), [301, `/pages/${to}/one`]);
  assert.deepEqual(await sentTo(`/pages/${from}.atom`), [301, `/pages/${to}.atom`]);
  assert.equal((await visit(`/pages/${from}/one`, there)).status, 404);
  await patchType(type.id, { settings: { address: from } });
  assert.equal((await visit(`/pages/${from}/one`)).status, 200);
  assert.deepEqual(await sentTo(`/pages/${to}/one`), [301, `/pages/${from}/one`]);
  await patchType(type.id, { settings: { address: `quiet-${run}` }, createRedirects: false });
  assert.equal((await visit(`/pages/${from}`)).status, 404);
});

test('ten thousand entries are redirected in batches that survive being stopped', { skip, timeout: 240_000 }, async () => {
  const [from, to] = [`big-${run}`, `large-${run}`];
  const type = await typeOf(from);
  await manyIn(type, 10_000);
  const moves = (executor, batch) => new EntryAddressMoves(executor, mysqlDialect, async () => ['fr-FR'], batch);

  const began = Date.now();
  await patchType(type.id, { settings: { address: to } });
  assert.ok(Date.now() - began < 5_000, 'the merchant does not wait for all of them');
  assert.ok((await rulesFrom(from)) >= 500);

  // A batch that dies while its rules are being written leaves neither them nor its progress.
  const real = new MysqlExecutor({ pool });
  const failing = new Proxy(real, {
    get(target, name) {
      if (name !== 'begin') return typeof target[name] === 'function' ? target[name].bind(target) : target[name];
      return async () => {
        const session = await target.begin();
        return new Proxy(session, {
          get(inner, part) {
            if (part !== 'execute') return typeof inner[part] === 'function' ? inner[part].bind(inner) : inner[part];
            return (text, values) => {
              if (/INSERT INTO .?url_redirects/.test(text)) throw new Error('the power went');
              return inner.execute(text, values);
            };
          },
        });
      };
    },
  });
  const progress = async () => (await sql('SELECT last_entry_id, done_rows FROM content_address_moves WHERE from_address = ?', [from]))[0];
  const [rulesBefore, before_] = [await rulesFrom(from), await progress()];
  await assert.rejects(moves(failing).work(HERE), /the power went/);
  assert.deepEqual([await rulesFrom(from), await progress()], [rulesBefore, before_]);

  // An entry renamed before its turn is reached is still found at the address it had first.
  const last = `${type.id.slice(0, 20)}-09999`;
  await patchEntry(last, { handle: 'renamed-meanwhile' });
  // Two at once, as two schedulers would be.
  await Promise.all([moves(real).work(HERE), moves(real).work(HERE)]);
  await moves(real).work(HERE);
  assert.equal(await rulesFrom(from), 10_001);
  const [row] = await sql('SELECT done_rows, finished_at FROM content_address_moves WHERE from_address = ?', [from]);
  assert.ok(row.finished_at);
  assert.equal(Number(row.done_rows), 10_000);
  const [{ live }] = await sql('SELECT COUNT(*) AS live FROM url_redirects WHERE deleted_at IS NULL AND path LIKE ?', [`/pages/${from}/%`]);
  assert.equal(Number(live), 10_001, 'no address has two rules');
  for (const n of ['n00000', 'n05000']) assert.deepEqual(await sentTo(`/pages/${from}/${n}`), [301, `/pages/${to}/${n}`]);
  assert.deepEqual(await sentTo(`/pages/${from}/n09999`), [301, `/pages/${to}/renamed-meanwhile`]);
});

test('an entry nobody can see yet is previewed by a signed link, and by nothing else', { skip }, async () => {
  const type = await typeOf(`peek-${run}`);
  const one = await entryOf(type, 'Secret pie', { status: 'draft' });
  const { url } = await ok('POST', `/content/metaobjects/${one.id}/preview-link`);
  const { pathname, search, hostname } = new URL(url);
  assert.equal(hostname, here);
  const seen = await visit(`${pathname}${search}`);
  assert.equal(seen.status, 200);
  assert.match(seen.body, /Secret pie/);
  assert.match(seen.headers['cache-control'], /no-store/);
  assert.match(`${seen.body}${seen.headers['x-robots-tag']}`, /noindex/);
  assert.equal((await visit(pathname)).status, 404);
  assert.equal((await visit(`${pathname}${search}`, there)).status, 403);
  assert.equal((await visit(`${pathname}${search.slice(0, -4)}aaaa`)).status, 403);

  const bare = await typeOf(`none-${run}`, { hasPages: false });
  await refused('content.error.noEntryPages', 'POST', `/content/metaobjects/${(await entryOf(bare, 'X')).id}/preview-link`);
});

test('what a merchant writes for a search listing is what the page says', { skip }, async () => {
  const type = await typeOf(`seo-${run}`, { listTitle: 'Things' });
  const one = await entryOf(type, 'Plain', { values: { name: 'Plain', text: '<p>Body words.</p>' } });
  await ok('PATCH', `/content/metaobjects/${one.id}/seo`, { title: 'Chosen title', description: 'Chosen words' });
  await ok('PATCH', `/content/metaobject-definitions/${type.id}/seo`, { title: 'All things' });
  await ok('PATCH', `/content/metaobject-definitions/${type.id}/translations`, { locale: 'fr-FR', values: { listTitle: 'Les choses' } });
  const page = (await visit(`/pages/seo-${run}/plain`)).body;
  assert.match(page, /<title>\s*Chosen title/);
  assert.match(page, /content="Chosen words"/);
  assert.match((await visit(`/pages/seo-${run}`)).body, /<title>\s*All things/);
  assert.match((await visit(`/fr-fr/pages/seo-${run}`)).body, /Les choses/);
});

test('an entry appears when its date comes, and is announced by the job', { skip, timeout: 150_000 }, async () => {
  const type = await typeOf(`soon-${run}`);
  const one = await entryOf(type, 'Soon', { publishedAt: new Date(Date.now() + 4_000).toISOString() });
  const [path, list] = [`/pages/soon-${run}/soon`, `/pages/soon-${run}`];
  assert.equal((await visit(path)).status, 404);
  assert.doesNotMatch((await visit(list)).body, /Soon<\/a>/);
  const announced = async () => (await sql('SELECT announced_at FROM metaobject_entries WHERE id = ?', [one.id]))[0].announced_at;
  assert.equal(await announced(), null);
  for (const until = Date.now() + 130_000; !(await announced()); await new Promise((r) => setTimeout(r, 1_000))) {
    assert.ok(Date.now() < until, 'never announced');
  }
  assert.equal((await visit(path)).status, 200);
  assert.match((await visit(list)).body, /Soon<\/a>/);
});
