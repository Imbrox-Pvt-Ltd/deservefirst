/**
 * Storefront · tests/public-writes.test.mjs
 * A write that can change a public page clears it, including one nobody has
 * written yet.
 *
 * Two halves. The mechanism, on fakes; and a reading of the source, which
 * fails when a table a public page shows is put on the exempt list, or when a
 * database connection is opened that nothing watches.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { tableWriteOf, watchWrites } from '../../../dist/core/database/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import {
  CLEARED_BY_EVENT,
  NEVER_ON_A_SHARED_PAGE,
  changesPublicPages,
  storesChangedBy,
} from '../../../dist/storefront/domain/index.js';
import { MemoryPageCache, SqlStoreResolver } from '../../../dist/storefront/infrastructure/index.js';
import { CONTENT_EVENTS } from '../../../dist/modules/content/events/index.js';

const src = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(`${src}${path}`, 'utf8');
const tablesIn = (source) =>
  [...source.matchAll(/\.(?:table|join|leftJoin)(?:<[^(]*>)?\(\s*'([a-z_]+)'/g)].map((m) => m[1]);

test('the table and the kind of a write are read from the statement', () => {
  const of = (sql) => { const w = tableWriteOf(sql); return w && [w.table, w.inserts]; };
  assert.deepEqual(of('INSERT INTO `pages` (`id`) VALUES (?)'), ['pages', true]);
  assert.deepEqual(of('UPDATE "policies" SET "body" = $1'), ['policies', false]);
  assert.deepEqual(of('  delete from menus where id = ?'), ['menus', false]);
  assert.deepEqual(of('UPDATE `shop`.`stores` SET x = 1'), ['stores', false]);
  assert.equal(of('SELECT * FROM pages -- update pages'), null);
});

const fake = () => {
  const log = [];
  const run = async (sql) => (log.push(sql), { affectedRows: sql.includes('NOTHING') ? 0 : 1 });
  return {
    log,
    execute: run,
    query: async (sql) => (log.push(sql), []),
    begin: async () => ({
      execute: run,
      query: async () => [],
      commit: async () => void log.push('COMMIT'),
      rollback: async () => void log.push('ROLLBACK'),
    }),
  };
};

test('a write is told after it happened, and a read or an empty write is not', async () => {
  const base = fake();
  const told = [];
  const executor = watchWrites(base, (write) => void told.push([write.table, base.log.length]));
  await executor.query('SELECT 1 FROM pages', []);
  await executor.execute('UPDATE pages SET x = 1 /* NOTHING */', []);
  assert.deepEqual(told, []);
  await executor.execute('UPDATE pages SET x = 1', []);
  assert.deepEqual(told, [['pages', 3]]);
  await executor.execute('TRUNCATE pages', []);
  assert.equal(told[1][0], null, 'a write that cannot be read is still a write');
});

test('a transaction tells on commit, and never when it is rolled back', async () => {
  const base = fake();
  const told = [];
  const executor = watchWrites(base, (write) => void told.push(write.table));
  const kept = await executor.begin();
  await kept.execute('UPDATE policies SET x = 1', []);
  assert.deepEqual(told, [], 'nothing is public before the commit');
  await kept.commit();
  assert.deepEqual(told, ['policies']);
  const dropped = await executor.begin();
  await dropped.execute('UPDATE policies SET x = 1', []);
  await dropped.rollback();
  assert.deepEqual(told, ['policies']);
});

test('the stores cleared are the one asking and any the statement names', () => {
  const served = (id) => ['a', 'b'].includes(id);
  const of = (table, parameters, current = null, inserts = false) =>
    storesChangedBy({ table, parameters, inserts }, current, served);
  assert.deepEqual(of('pages', ['x'], 'a'), ['a']);
  assert.deepEqual(of('stores', ['Name', 'b']), ['b'], 'an operator stands in no store');
  assert.deepEqual(of('stores', ['Name', 'b'], 'a'), ['a', 'b']);
  assert.deepEqual(of('stores', ['new'], null, true), [], 'a sign-up clears nobody');
  assert.equal(of('pages', ['x']), 'all', 'a change naming no store could be anybody\u2019s');
  assert.equal(of('platform_settings', ['x'], 'a'), 'all');
  assert.equal(of(null, [], 'a'), 'all');
  assert.deepEqual(of('sessions', ['x'], 'a'), []);
});

test('anything not named clears pages, a table invented tomorrow included', () => {
  for (const table of ['pages', 'pages_seo', 'policies', 'policies_translations', 'stores', 'menus',
    'files', 'files_translations', 'store_settings', 'storefront_preferences', 'blogs', 'blogs_seo',
    'blog_posts_tags', 'url_redirects', 'themes', 'store_module_states', 'metaobject_entries', 'invented']) {
    assert.equal(changesPublicPages(table), true, table);
  }
  assert.equal(changesPublicPages('pages_timeline'), false);
});

/**
 * The mail queue writes by message id, outside any store's request. A write
 * that names no store clears every store, so one password reset would have
 * emptied every cache, once for each step of its delivery.
 */
test('sending an email clears nobody\u2019s pages', () => {
  const step = { table: 'mail_messages', inserts: false, parameters: ['msg_1'] };
  assert.deepEqual(storesChangedBy(step, null, () => false), []);
  assert.equal(storesChangedBy({ ...step, table: 'invented' }, null, () => false), 'all');
});

/**
 * Read by the storefront and exempt all the same. Each is read only for the
 * visitor it belongs to, or only by a preview, and neither is ever kept.
 * Adding a line here is a claim that no shared page prints the table.
 */
const READ_FOR_ONE_VISITOR = ['contact_messages', 'request_lines', 'requests', 'theme_drafts'];

/** Kept beside the storefront's reads and used by the admin's own routes alone. */
const ADMIN_ONLY = ['subscribers.ts', 'entry-address-moves.ts'];

test('no table a public page reads is exempt', () => {
  const files = readdirSync(`${src}storefront/infrastructure`)
    .filter((name) => name.endsWith('.ts') && !ADMIN_ONLY.includes(name));
  const reads = new Set(files.flatMap((name) => tablesIn(read(`storefront/infrastructure/${name}`))));
  assert.ok(reads.size > 25, 'the reading of the source still finds tables');
  const exempt = [...reads].filter((table) => !changesPublicPages(table)).sort();
  // Comments are read to judge an old page, and are cleared by their events.
  assert.deepEqual(exempt, [...Object.keys(CLEARED_BY_EVENT), ...READ_FOR_ONE_VISITOR].sort());
});

test('what is cleared by an event names events the module really sends', () => {
  const sent = new Set(Object.values(CONTENT_EVENTS));
  for (const type of Object.values(CLEARED_BY_EVENT).flat()) assert.ok(sent.has(type), type);
  for (const [table, why] of Object.entries(NEVER_ON_A_SHARED_PAGE)) assert.ok(why.length >= 5, table);
});

test('the one connection the platform opens is the watched one', () => {
  const root = read('composition-root.ts');
  assert.equal(root.match(/new MysqlExecutor\(/g).length, 1);
  // `joinable` outside: a page is told of a joined write once it is committed.
  assert.match(root, /const executor = joinable\(\s*watchWrites\(guardExecutor\(new MysqlExecutor\(/);
  assert.match(root, /publicSite = storefront;/);
  const elsewhere = readdirSync(src, { recursive: true })
    .map(String)
    .filter((path) => path.endsWith('.ts') && path !== 'composition-root.ts')
    .filter((path) => /new MysqlExecutor\(/.test(read(path)));
  // Where a store is kept, and what the query guard found. No page says either.
  assert.deepEqual(elsewhere.sort(), ['core/platform/isolation-findings.ts', 'core/platform/shard-directory-store.ts']);
});

test('a write reaches the resolver and the pages of the store it names', async () => {
  const cache = new MemoryPageCache();
  const forgotten = [];
  const handler = new StorefrontHandler(
    {
      resolve: async (host) => ({ storeId: host, suspended: true }),
      forgetStore: (id) => forgotten.push(id),
      forgetAll: () => forgotten.push('all'),
    },
    { pageCache: cache },
  );
  await handler.handle({ host: 'a', path: '/', query: '', method: 'GET' });
  await handler.wrote({ table: 'stores', inserts: false, parameters: ['a'] }, null);
  assert.equal(cache.epochFor('a'), 1);
  assert.equal(cache.epochFor('b'), 0);
  await handler.wrote({ table: 'platform_settings', inserts: false, parameters: [] }, null);
  assert.equal(cache.epochFor('b'), 1);
  assert.deepEqual(forgotten, ['a', 'all']);
});

test('a visitor arriving while a store is made private is answered as private', async () => {
  const resolver = new SqlStoreResolver({}, { storefrontHost: 'test' });
  let type = 'live';
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let lookups = 0;
  resolver.lookup = async () => {
    lookups += 1;
    const seen = { storeId: 's', closed: type === 'password_protected' };
    if (lookups === 1) await held;
    return seen;
  };
  const early = resolver.resolve('a.test');
  type = 'password_protected';
  resolver.forgetStore('s');
  release();
  assert.equal((await early).closed, true);
});

test('a page kept while a site was open is never found once it is private', async () => {
  let closed = false;
  const asked = [];
  const cache = new MemoryPageCache();
  const get = cache.get.bind(cache);
  cache.get = async (key) => (asked.push(key), get(key));
  const handler = new StorefrontHandler(
    { resolve: async () => ({ storeId: 's', closed, theme: { reuseKey: async () => 'v1' }, data: {} }) },
    { pageCache: cache },
  );
  const ask = () => handler.handle({ host: 'a', path: '/', query: '', method: 'GET' }).catch(() => null);
  await ask();
  assert.equal(asked.length, 1, 'an open site looks for one');
  // Another process made the change: nothing here was told to clear anything.
  closed = true;
  await ask();
  assert.equal(asked.length, 1, 'a private site is answered before any kept page is looked for');
});

test('a domain somebody tried before it was connected answers from then on', async () => {
  const resolver = new SqlStoreResolver({}, { storefrontHost: 'test' });
  let connected = null;
  resolver.lookup = async () => connected;
  assert.equal(await resolver.resolve('journal.example'), null);
  connected = { storeId: 's' };
  // As the write that connects it does, and under one store of many.
  assert.deepEqual(storesChangedBy({ table: 'store_domains', inserts: false, parameters: [] }, 's', () => false), ['s']);
  resolver.forgetStore('s');
  assert.equal((await resolver.resolve('journal.example')).storeId, 's');
});
