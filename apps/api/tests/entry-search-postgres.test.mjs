/**
 * apps/api · tests/entry-search-postgres.test.mjs
 * What a search in French finds, and entry names given their emoji back, on Postgres.
 *
 * MySQL is held to the same by entry-pages.e2e and content-types-migration. The
 * tables here come from the manifest, in a schema of their own that is dropped
 * afterwards. Runs when DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { restoreEntryNames } from '../dist/modules/content/infrastructure/restore-entry-names.js';
import { SqlStorefrontData } from '../dist/storefront/infrastructure/index.js';
import { entriesSaying } from '../dist/storefront/infrastructure/sql-content-types.js';
import { postgresSchema } from './own-postgres.mjs';

const TABLES = ['blog_posts', 'blogs', 'metaobject_definitions', 'metaobject_entries', 'pages'];
const BESIDE = ['blog_posts_tags', 'blog_posts_translations', 'metaobject_entries_translations', 'pages_translations'];
const { skip, psql, insert, executor, create, drop } = postgresSchema('entry_search_check', TABLES, BESIDE);
const query = new Query(executor, postgresDialect, { storeScopedTables: [] });

const fields = JSON.stringify(
  Object.entries({ name: 'single_line_text', tips: 'list.single_line_text', steps: 'rich_text' })
    .map(([key, type]) => ({ key, name: key, type, required: false, description: null })),
);
const typeOf = (id, more = {}) =>
  insert('metaobject_definitions', {
    id, store_id: 's1', handle: id, type: id, name: id, fields, display_name_key: 'name', has_pages: true, address: id, on_storefront: true, ...more,
  });
/** A live entry and what a translator wrote for one of its fields. */
const entryOf = (id, type, field, value, more = {}, status = 'published') => {
  insert('metaobject_entries', {
    id, store_id: 's1', definition_id: type, handle: id, values: JSON.stringify({ name: `Title ${id}`, tips: '["x"]', steps: '<p>x</p>' }),
    display_name: `Title ${id}`, status: 'published', published_at: '2026-01-01', ...more,
  });
  insert('metaobject_entries_translations', {
    id: `t-${id}`, store_id: more.store_id ?? 's1', owner_id: id, field: `values.${field}`, locale: 'fr-FR', value, status,
  });
};
/** An entry as migration 0023 left it: the name it was copied with, beside the value. */
const copied = (id, name, stored) =>
  insert('metaobject_entries', { id, store_id: 's2', definition_id: 'cake', handle: id, values: JSON.stringify({ name }), display_name: stored, status: 'draft' });

before(() => {
  if (skip) return;
  create();
  typeOf('open', { translatable: true });
  typeOf('unset');
  typeOf('shut', { translatable: false });
  typeOf('hidden', { on_storefront: false });
  typeOf('cake', { store_id: 's2' });

  entryOf('named', 'open', 'name', 'Tarte aux Pommes');
  entryOf('older', 'unset', 'name', 'Tarte simple');
  entryOf('listed', 'open', 'tips', 'Farine\nSel fin');
  entryOf('rich', 'open', 'steps', '<p>Pétrir la <strong>pâte</strong></p>');
  entryOf('percent', 'open', 'name', 'Remise 50% nette');
  // None of these is on a page a visitor reads in French.
  entryOf('removed', 'open', 'gone', 'Tarte disparue');
  entryOf('draft', 'open', 'name', 'Tarte brouillon', { status: 'draft', published_at: null });
  entryOf('later', 'open', 'name', 'Tarte demain', { published_at: '2099-01-01' });
  entryOf('untold', 'open', 'name', 'Tarte en cours', {}, 'draft');
  entryOf('closed', 'shut', 'name', 'Tarte close');
  entryOf('kept', 'hidden', 'name', 'Tarte interne');
  entryOf('foreign', 'open', 'name', 'Tarte voisine', { store_id: 's2' });
  insert('pages', { id: 'p1', store_id: 's1', handle: 'about', title: 'About', body: '<p>x</p>', status: 'published' });
  insert('pages_translations', { id: 'tp', store_id: 's1', owner_id: 'p1', field: 'title', locale: 'fr-FR', value: 'Tarte maison', status: 'published' });

  copied('lost', 'Cake 🍰', 'Cake ?');
  copied('asked', 'Really?', 'Really?');
  copied('long', '🍰'.repeat(300), '?'.repeat(255));
});

after(() => {
  drop();
});

test('Postgres finds what an entry says in French, and nothing a visitor may not see', { skip }, async () => {
  const found = async (words, locales = ['fr-FR']) => (await entriesSaying(query, 's1', words, 20, locales)).map(({ id }) => id).sort();
  assert.deepEqual(await found('tarte'), ['named', 'older']);
  assert.deepEqual(await found('TARTE AUX'), ['named']);
  assert.deepEqual(await found('sel fin'), ['listed']);
  assert.deepEqual(await found('pâte'), ['rich']);
  assert.deepEqual(await found('50%'), ['percent']);
  assert.deepEqual(await found('100%'), []);
  assert.deepEqual(await found('strong'), [], 'markup is not what it says');
  assert.deepEqual(await found('Title named'), ['named'], 'the original words still find it');
  assert.deepEqual(await found('tarte', []), [], 'French words find nothing in English');
});

test('Postgres answers the search of the site in French, pages and entries together', { skip }, async () => {
  const data = new SqlStorefrontData(executor, 'shop.test', postgresDialect);
  const { pages, entries, articles } = await withRequestContext(jobContext('s1'), () => data.search('tarte', 10, ['pages', 'articles', 'entries'], ['fr-FR']));
  assert.deepEqual([pages.map(({ id }) => id), entries.map(({ id }) => id).sort(), articles.length], [['p1'], ['named', 'older'], 0]);
});

test('Postgres gives entry names their emoji back, once, and leaves a real question mark', { skip }, async () => {
  const stored = (id) => psql(`SELECT display_name FROM metaobject_entries WHERE id = '${id}';`);
  assert.equal(await restoreEntryNames(query), 2);
  assert.deepEqual([stored('lost'), stored('asked'), stored('long')], ['Cake 🍰', 'Really?', '🍰'.repeat(255)]);
  assert.equal(await restoreEntryNames(query), 0);
});
