/**
 * Storefront · tests/editor-resource-status.test.mjs
 * "Published" means a different word for each kind of record.
 *
 * **B31-003.** The theme editor's resource picker marks each record published
 * or not, which is the one thing that screen is for: a merchant putting a
 * product into a section needs to know whether customers will see it. It
 * decided this by comparing `status` to the literal `'published'` for every
 * kind at once.
 *
 * A page is `published`. An article is `published`. A product is **`active`** —
 * nothing in the products table has ever held the string `published`, in any
 * store, in any seed. So every product in the picker was marked unpublished,
 * including the ones on sale right now.
 *
 * It survived because the statement was correct SQL comparing a real column to
 * a plausible value, and because the flag renders as an absence rather than an
 * error. Nothing throws when the answer is always no.
 *
 * These tests compile the projection and read the value it binds, which is the
 * only place the difference is visible.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { withRequestContext, storefrontContext } from '../../../dist/core/tenant-context/index.js';
import { SqlEditorResources } from '../../../dist/storefront/infrastructure/sql-editor-resources.js';

const STORE = 'store_1';

/** The statement `resolve` builds for one kind of record. */
async function statementFor(type) {
  const seen = [];
  const executor = {
    async query(sql, parameters) {
      seen.push({ sql, parameters });
      return [];
    },
  };
  const resources = new SqlEditorResources(executor, mysqlDialect);
  await withRequestContext(storefrontContext(STORE), () => resources.resolve(type, ['a']));
  return seen[0];
}

test('a product counts as published when it is active, not "published"', async () => {
  const { sql, parameters } = await statementFor('product');

  assert.match(sql, /CASE WHEN `status` = \?/, sql);
  assert.ok(
    parameters.includes('active'),
    `a product is public when active; this compares against ${JSON.stringify(parameters)}`,
  );
  assert.ok(
    !parameters.includes('published'),
    'no product row has ever held "published" — comparing against it answers no, always',
  );
});

test('a page still counts as published when it is published', async () => {
  // The other half of the same claim: fixing products must not move pages.
  const { parameters } = await statementFor('page');
  assert.ok(parameters.includes('published'), JSON.stringify(parameters));
  assert.ok(!parameters.includes('active'));
});

test('an article still counts as published when it is published', async () => {
  const { parameters } = await statementFor('article');
  assert.ok(parameters.includes('published'), JSON.stringify(parameters));
});

test('a kind with no status column asks about no status at all', async () => {
  /**
   * Collections, blogs and link lists are public by existing. A CASE over a
   * `status` column they do not have would be an unknown-column error at the
   * database, a long way from here.
   */
  for (const type of ['collection', 'blog', 'link_list']) {
    const { sql } = await statementFor(type);
    assert.ok(!sql.includes('status'), `${type}: ${sql}`);
  }
});

test('the projection never writes a value into the statement text', async () => {
  /**
   * The adapter's standing property, and worth pinning on a projection because
   * projections are where literals are most tempting: the "always published" 1
   * and the empty context string are BOUND, like everything else.
   */
  const { sql, parameters } = await statementFor('collection');

  assert.ok(!/'[^']*'/.test(sql), `a quoted literal reached the SQL: ${sql}`);
  assert.deepEqual(parameters.slice(0, 3), ['', 1, STORE], parameters);
});

/** What `sample` asks, and what it makes of the rows it is given. */
async function sampleOf(rows, ...args) {
  const seen = [];
  const executor = { query: async (sql, parameters) => (seen.push({ sql, parameters }), rows) };
  const answer = await withRequestContext(storefrontContext(STORE), () =>
    new SqlEditorResources(executor, mysqlDialect).sample(...args),
  );
  return { answer, ...seen[0] };
}

test('a post with a date still to come does not count as published', async () => {
  const { sql } = await statementFor('article');
  assert.match(sql, /published_at` <= (UTC_TIMESTAMP|NOW|CURRENT_TIMESTAMP)/i, sql);
});

test('the preview shows a live record first, and any other when there is none', async () => {
  const row = { id: 'a1', handle: 'soon', blog_handle: 'news', title: 'Soon', context: 'News', published: 0 };
  const { answer, sql, parameters } = await sampleOf([row], 'article');
  assert.deepEqual(answer, { id: 'a1', handle: 'news/soon', published: false });
  assert.match(sql, /ORDER BY `published` DESC, .*LIMIT/s, sql);
  assert.ok(parameters.includes(STORE), 'only this store’s posts');
  assert.equal((await sampleOf([], 'article')).answer, null);
});

test('a post asked for by name is that post, in that blog', async () => {
  const rows = ['notes', 'news'].map((blog) => ({
    id: blog, handle: 'same', blog_handle: blog, title: 'Same', context: blog, published: 1,
  }));
  assert.equal((await sampleOf(rows, 'article', 'news/same')).answer.id, 'news');
  assert.equal((await sampleOf(rows, 'article', 'gone/same')).answer, null);
});
