/**
 * Storefront · tests/search-words.test.mjs
 * Search finds the beginning of a word in a title, a tag and the text.
 *
 * It read titles and handles only, so "mill" missed the posts tagged "Mills".
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mentions, openingOf } from '../../../dist/storefront/domain/index.js';
import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/index.js';
import { mysqlDialect, postgresDialect } from '../../../dist/core/list-engine/dialect.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

const row = (id, body, title = id) => ({ id, handle: id, title, body, excerpt: null, blog_id: 'b', status: 'published' });

/** The first statement answers with `named`, the one reading the text with `said`. */
async function searchArticles(terms, { named = [], said = [], limit = 10, dialect = mysqlDialect } = {}) {
  const { executor, seen } = guardedRecorder((call) => (call === 0 ? named : said));
  const found = await withRequestContext(storefrontContext('store_1'), () =>
    new SqlStorefrontData(executor, 'x.test', dialect).search(terms, limit, ['articles']),
  );
  return { ids: found.articles.map((post) => post.id), seen };
}

test('a word is found by its beginning, not by its middle or its markup', () => {
  assert.ok(mentions('<p>Two <b>Mills</b> by the river</p>', 'mill'));
  assert.ok(mentions('<p>(mill)</p>', 'Mill'));
  assert.ok(mentions('<p>Caf\u00e9 and cr\u00eape</p>', 'cafe'));
  assert.ok(mentions('<p>two  mills</p>', 'two mill'));
  assert.ok(!mentions('<p>A windmill</p>', 'mill'));
  assert.ok(!mentions('<p class="mill"><strong>x</strong></p>', 'mill'));
  assert.ok(!mentions('<strong>x</strong>', 'strong'));
  assert.ok(!mentions('<p>anything</p>', '  '));
  assert.ok(mentions('<p>\u53e4\u3044\u5de5\u5834</p>', '\u5de5\u5834'), 'no spaces to begin a word after');
});

test('titles and tags first, then the posts whose text says it', async () => {
  const { ids, seen } = await searchArticles('mill', {
    named: [row('tagged', '')],
    said: [row('tagged', '<p>mills</p>'), row('text', '<p>The mills</p>'), row('middle', '<p>windmill</p>')],
  });
  assert.deepEqual(ids, ['tagged', 'text']);
  assert.match(seen[0].sql, /EXISTS \(SELECT .*blog_posts_tags/s);
  for (const { sql, parameters } of seen) {
    assert.match(sql, /store_id/);
    assert.match(sql, /published_at/, 'a scheduled post stays unfindable');
    assert.ok(parameters.includes('store_1'));
  }
});

test('a full page of titles reads no text', async () => {
  const { ids, seen } = await searchArticles('a', { named: [row('one', ''), row('two', '')], limit: 2 });
  assert.deepEqual(ids, ['one', 'two']);
  assert.equal(seen.length, 1);
});

test('signs are searched for as typed, and capitals do not matter on either database', async () => {
  const { seen } = await searchArticles('50%');
  assert.ok(seen[0].parameters.includes('%50\\%%'));
  assert.match((await searchArticles('mill', { dialect: postgresDialect })).seen[0].sql, /ILIKE/);
});

test('a cut text ends in one mark', () => {
  const text = 'The spelling was put right. Then it went on for a while.';
  assert.equal(openingOf(text, 27), 'The spelling was put right\u2026');
  assert.equal(openingOf(text, 28), 'The spelling was put right\u2026');
  assert.equal(openingOf('Short.', 27), 'Short.');
});
