/**
 * apps/api · tests/content-types-postgres.test.mjs
 * What a visitor may read of content types and entries, on Postgres.
 *
 * MySQL is held to the same by content-types.e2e. The tables here come from the
 * manifest, in a schema of their own that is dropped afterwards. Runs when
 * DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { entriesOf, entryAt, typeAt, typeNamed } from '../dist/storefront/infrastructure/sql-content-types.js';
import { SqlEntryRepository, SqlPageAddresses } from '../dist/modules/content/infrastructure/index.js';
import { BlogAddressMoves } from '../dist/storefront/infrastructure/blog-address-moves.js';
import { EntryAddressMoves } from '../dist/storefront/infrastructure/entry-address-moves.js';
import { SqlStorefrontData } from '../dist/storefront/infrastructure/index.js';
import { SqlMenuTargets } from '../dist/storefront/infrastructure/sql-menu-targets.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { publishedEntries } from '../dist/storefront/infrastructure/sql-custom-data.js';
import { SqlEditorContent } from '../dist/storefront/infrastructure/sql-editor-content.js';
import { idsNamed } from '../dist/storefront/infrastructure/sql-setting-names.js';
import { postgresSchema } from './own-postgres.mjs';

const TABLES = ['blog_posts', 'blogs', 'content_address_moves', 'earlier_handles', 'metaobject_definitions', 'metaobject_entries', 'pages', 'url_redirects'];
const { skip, psql, insert, executor, create, drop } = postgresSchema('content_types_check', TABLES, ['blog_posts_translations', 'blogs_translations', 'metaobject_entries_translations', 'pages_translations']);
const query = new Query(executor, postgresDialect, { storeScopedTables: [] });

before(() => {
  if (skip) return;
  create();

  const fields = JSON.stringify([{ key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null }]);
  const type = (id, more) =>
    insert('metaobject_definitions', { id, store_id: 's1', handle: id, type: id, name: id, fields, display_name_key: 'name', ...more });
  type('shown', { has_pages: true, address: 'recipes', on_storefront: true, entry_order: 'name' });
  type('kept', { has_pages: true, address: 'kept', on_storefront: false });
  type('older', { on_storefront: null });
  const entry = (id, definition, status, published, more = {}) =>
    insert('metaobject_entries', {
      id, store_id: 's1', definition_id: definition, handle: id, values: JSON.stringify({ name: id }),
      display_name: id, status, published_at: published, ...more,
    });
  entry('a', 'shown', 'published', '2026-02-01');
  entry('b', 'shown', 'published', '2026-01-01');
  entry('planned', 'shown', 'published', '2099-01-01');
  entry('draft', 'shown', 'draft', null);
  entry('gone', 'shown', 'published', '2026-01-01', { deleted_at: '2026-03-01' });
  entry('private', 'kept', 'published', '2026-01-01');
  entry('undated', 'older', 'published', null);
});

after(() => {
  drop();
});

test('Postgres answers with what is published, due and open to themes', { skip }, async () => {
  const type = await typeAt(query, 's1', 'recipes');
  assert.deepEqual([type.id, type.settings.order], ['shown', 'name']);
  assert.equal(await typeAt(query, 's2', 'recipes'), null);
  assert.equal(await typeAt(query, 's1', 'kept'), null);
  assert.equal(await typeNamed(query, 's1', 'kept'), null);
  assert.equal((await typeNamed(query, 's1', 'older')).settings.hasPages, false);

  const list = async (order) => (await entriesOf(query, 's1', 'shown', { order, limit: 5, offset: 0 })).entries.map(({ id }) => id);
  assert.deepEqual([await list('name'), await list('oldest'), await list('newest')], [['a', 'b'], ['b', 'a'], ['a', 'b']]);
  assert.equal((await entriesOf(query, 's1', 'shown', { order: 'name', limit: 1, offset: 0 })).total, 2);
  assert.equal((await entryAt(query, 's1', 'shown', 'a')).name, 'a');
  assert.equal(await entryAt(query, 's1', 'shown', 'planned'), null);

  const all = ['a', 'b', 'planned', 'draft', 'gone', 'private', 'undated'];
  assert.deepEqual((await publishedEntries(query, 's1', all)).map(({ id }) => id).sort(), ['a', 'b', 'undated']);
});

const inStore = (work) => withRequestContext(jobContext('s1'), work);

test('Postgres moves a type’s addresses in batches, and takes no address twice', { skip }, async () => {
  const moves = new EntryAddressMoves(executor, postgresDialect, async () => ['fr-FR'], 1);
  insert('metaobject_entries_translations', { id: 't1', store_id: 's1', owner_id: 'b', field: 'handle', locale: 'fr-FR', value: 'bé', status: 'published' });
  const renamed = { definitionId: 'shown', address: 'dishes', previousAddress: 'recipes', hadPages: true, hasPages: true };
  assert.equal(await moves.typeUpdated('s1', renamed), 2);
  assert.equal(psql('SELECT done_rows FROM content_address_moves'), '1');
  await moves.work('s1');
  const rules = () => psql('SELECT path || $$>$$ || target FROM url_redirects WHERE deleted_at IS NULL').split('\n').sort();
  assert.deepEqual(await rules(), [
    '/fr-fr/pages/recipes/bé>/fr-fr/pages/dishes/bé',
    '/pages/recipes/a>/pages/dishes/a', '/pages/recipes/b>/pages/dishes/b', '/pages/recipes>/pages/dishes',
  ].sort());
  assert.equal(psql('SELECT count(*) FROM content_address_moves WHERE finished_at IS NULL'), '0');
  await moves.entryUpdated('s1', { entryId: 'a', definitionId: 'shown', handle: 'a', previousHandle: 'first', address: 'dishes', hasPages: true });
  assert.ok((await rules()).includes('/pages/dishes/first>/pages/dishes/a'));
});

test('Postgres moves a blog with its posts, there and back', { skip }, async () => {
  const moves = new BlogAddressMoves(executor, postgresDialect, async () => ['fr-FR']);
  insert('blogs', { id: 'bl', store_id: 's9', handle: 'after', title: 'Blog' });
  insert('blog_posts', { id: 'bp', store_id: 's9', blog_id: 'bl', handle: 'post', title: 'Post', status: 'draft' });
  insert('blog_posts_translations', { id: 't9', store_id: 's9', owner_id: 'bp', field: 'handle', locale: 'fr-FR', value: 'été', status: 'published' });
  const rules = () =>
    psql("SELECT path || $$>$$ || target FROM url_redirects WHERE deleted_at IS NULL AND store_id = $$s9$$").split('\n').sort();
  const both = { createRedirect: true, createPostRedirects: true };
  assert.equal(await moves.blogUpdated('s9', { handle: 'after', previousHandle: 'before', ...both }), 3);
  assert.deepEqual(rules(), [
    '/blogs/before/post>/blogs/after/post', '/blogs/before>/blogs/after', '/fr-fr/blogs/before/été>/fr-fr/blogs/after/été',
  ].sort());
  psql("UPDATE blogs SET handle = $$before$$ WHERE id = $$bl$$");
  await moves.blogUpdated('s9', { handle: 'before', previousHandle: 'after', ...both });
  assert.deepEqual(rules(), [
    '/blogs/after/post>/blogs/before/post', '/blogs/after>/blogs/before', '/fr-fr/blogs/after/été>/fr-fr/blogs/before/été',
  ].sort());
});

test('Postgres knows who has an address, whose day has come, and what a menu may name', { skip }, async () => {
  insert('pages', { id: 'p1', store_id: 's1', handle: 'about', title: 'About', status: 'draft', body: '' });
  insert('pages_translations', { id: 't2', store_id: 's1', owner_id: 'p1', field: 'handle', locale: 'fr-FR', value: 'a-propos', status: 'published' });
  await inStore(async () => {
    const addresses = new SqlPageAddresses(executor, postgresDialect);
    assert.deepEqual([await addresses.takenBy('about'), await addresses.takenBy('a-propos'), await addresses.takenBy('free')], ['About', 'About', null]);
    assert.equal(await addresses.typeAt('recipes'), 'shown');
    assert.deepEqual([...(await addresses.typesStarting('rec'))], ['recipes']);
    assert.deepEqual((await addresses.typesWithPages('s1', 10)).map(({ id }) => id), ['shown']);

    const entries = new SqlEntryRepository(executor, postgresDialect);
    assert.deepEqual((await entries.claimNewlyVisible(new Date())).map(({ id }) => id).sort(), ['a', 'b', 'private']);
    assert.deepEqual(await entries.claimNewlyVisible(new Date()), []);

    const targets = new SqlMenuTargets(executor, postgresDialect, async () => true);
    assert.deepEqual((await targets.search('entry', '')).map(({ url, visible }) => [url, visible]).slice(0, 2), [['/pages/recipes/a', true], ['/pages/recipes/b', true]]);
    assert.deepEqual((await targets.search('content_type', '')).map(({ url }) => url), ['/pages/recipes']);
  });
});

test('Postgres gives a field the pages, posts and blogs of its own store that anybody may read', { skip }, async () => {
  const ago = '2026-01-01';
  const blog = (id, more = {}) => insert('blogs', { id, store_id: 's1', handle: id, title: id, ...more });
  const post = (id, more = {}) =>
    insert('blog_posts', { id, store_id: 's1', blog_id: 'news', handle: id, title: id, status: 'published', published_at: ago, ...more });
  const page = (id, more = {}) => insert('pages', { id, store_id: 's1', handle: id, title: id, status: 'published', published_at: ago, ...more });
  blog('news');
  blog('news-gone', { deleted_at: ago });
  blog('news-there', { store_id: 's2' });
  for (const [make, name] of [[post, 'post'], [page, 'page']]) {
    make(name);
    make(`${name}-draft`, { status: 'draft' });
    make(`${name}-gone`, { deleted_at: ago });
    make(`${name}-there`, { store_id: 's2' });
  }
  post('post-planned', { published_at: '2099-01-01' });

  const data = new SqlStorefrontData(executor, 'shop.test', postgresDialect);
  const of = async (read, name) =>
    (await inStore(() => data[read](['', '-draft', '-gone', '-there', '-planned'].map((end) => name + end)))).map(({ id }) => id);
  assert.deepEqual(await of('referencedArticles', 'post'), ['post']);
  assert.deepEqual(await of('referencedPages', 'page'), ['page']);
  assert.deepEqual(await of('referencedBlogs', 'news'), ['news']);
});

test('Postgres finds content for the theme editor, and records by the names settings hold', { skip }, async () => {
  const picker = new SqlEditorContent(query, 's1');
  const any = { of: null, record: null, fits: null, kinds: [], entryType: null };
  const seen = (matches) => matches.map(({ handle, published }) => [handle, published]);
  assert.deepEqual(seen(await picker.search('content_type', any, 'SHO')), [['shown', true]]);
  assert.deepEqual(seen(await picker.resolve('content_type', any, ['kept', 'nothing'])), [['kept', false]]);
  assert.deepEqual(seen(await picker.search('entry', { ...any, of: 'shown' }, 'DRA')), [['draft', false]]);
  assert.deepEqual(seen(await picker.resolve('entry', any, ['shown/b', 'kept/b', 'shown/gone', 'shown/a'])), [['shown/b', true], ['shown/a', true]]);
  assert.deepEqual(seen(await picker.search('content_field', { ...any, of: 'shown', fits: 'text' }, '')), [['name', true]]);
  assert.equal((await picker.sample('shown', 'draft')).published, false);
  assert.equal(await picker.sample('shown', 'gone'), null);
  assert.deepEqual(await new SqlEditorContent(query, 's2').search('content_type', any, ''), []);

  const page = psql("SELECT handle FROM pages WHERE store_id = 's1' AND deleted_at IS NULL LIMIT 1");
  for (const [kind, name] of [['entry', 'shown/a'], ...(page ? [['page', page]] : [])]) {
    assert.deepEqual([...(await idsNamed(query, 's1', kind, [name, 'nobody/here'])).keys()], [name]);
    assert.equal((await idsNamed(query, 's2', kind, [name])).size, 0);
  }
});

test('Postgres records the handle an entry gives up, and finds the entry by it', { skip }, async () => {
  const picker = new SqlEditorContent(query, 's1');
  const any = { of: null, record: null, fits: null, kinds: [], entryType: null };
  const entries = new SqlEntryRepository(executor, postgresDialect);
  const rename = (id, handle) =>
    inStore(async () => {
      const entry = await entries.findById(id);
      return entries.update({ ...entry, handle, version: entry.version + 1 }, entry.version, [], entry.handle);
    });
  const id = [...(await idsNamed(query, 's1', 'entry', ['shown/b'])).values()][0];
  await rename(id, 'b-later');
  await rename(id, 'b-now');
  await rename(id, 'b-now');
  assert.equal(psql("SELECT string_agg(was, ',' ORDER BY was) FROM earlier_handles WHERE store_id = 's1' AND kind = 'entry'"), 'b,b-later');
  assert.deepEqual([...(await idsNamed(query, 's1', 'entry', ['shown/b', 'shown/b-later', 'shown/b-now', 'kept/b-later']))].filter(([, found]) => found === id).map(([name]) => name).sort(), ['shown/b', 'shown/b-later', 'shown/b-now']);
  assert.equal((await idsNamed(query, 's2', 'entry', ['shown/b'])).size, 0);
  assert.deepEqual((await picker.resolve('entry', { ...any, of: 'shown' }, ['b', 'a'])).map(({ handle, now }) => [handle, now]), [['b', 'b-now'], ['a', undefined]]);
  assert.equal((await picker.sample('shown', 'b')).handle, 'b-now');
});
