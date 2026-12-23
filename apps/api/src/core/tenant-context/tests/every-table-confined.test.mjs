/**
 * Core · tenant-context/tests/every-table-confined.test.mjs
 * A statement that names its store once does not get away with a second table.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect, postgresDialect } from '../../../../dist/core/list-engine/dialect.js';
import { col, compare, exists, Query } from '../../../../dist/core/query/index.js';
import {
  guardFor, isolationLog, placeOf, QueryGuard, storefrontContext, tableReferences, UnscopedQueryError, withRequestContext,
} from '../../../../dist/core/tenant-context/index.js';

const storeScopedTables = ['posts', 'blogs', 'tags'];
const guard = new QueryGuard({ storeScopedTables, enforce: true });

const passes = [
  'SELECT id FROM posts WHERE store_id = ? AND id = ?',
  'SELECT "p"."id" FROM "posts" "p" WHERE "p"."store_id" IN ($1, $2)',
  'SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id AND b.store_id = ? WHERE p.store_id = ?',
  'SELECT p.id FROM posts AS p JOIN blogs AS b ON (b.store_id = p.store_id) AND b.id = p.blog_id WHERE p.store_id = ?',
  'SELECT p.id FROM posts p WHERE p.store_id = ? AND NOT EXISTS (SELECT 1 FROM tags t WHERE t.owner_id = p.id AND t.store_id = p.store_id)',
  'SELECT p.id FROM posts p WHERE p.store_id = ? AND (SELECT COUNT(*) FROM tags WHERE store_id = ? AND owner_id = p.id) > ?',
  'SELECT s.id FROM stores s JOIN posts p ON p.id = s.id WHERE p.store_id = ?',
  'UPDATE posts SET total = (SELECT COUNT(*) FROM tags t WHERE t.store_id = ?) WHERE store_id = ? AND id = ?',
  'DELETE FROM posts WHERE store_id = ? AND id = ?',
  'SELECT id FROM posts WHERE store_id = ? FOR UPDATE',
  "SELECT id FROM posts WHERE store_id = ? AND title = 'taken FROM tags'",
];
const refused = [
  ['tags', 'SELECT p.id FROM posts p WHERE p.store_id = ? AND EXISTS (SELECT t.id FROM tags t WHERE p.store_id = ? AND t.owner_id = p.id)'],
  ['tags', 'SELECT id FROM posts WHERE store_id = ? AND EXISTS (SELECT 1 FROM tags t WHERE t.owner_id = posts.id)'],
  ['blogs', 'SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id WHERE p.store_id = ?'],
  ['blogs', 'SELECT p.id FROM posts p LEFT JOIN blogs b ON b.id = p.blog_id WHERE p.store_id = ?'],
  ['posts', 'SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id WHERE b.store_id = ?'],
  ['posts', "SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id WHERE b.store_id = ? AND p.title = 'p.store_id = 1'"],
  ['tags', 'UPDATE posts SET total = (SELECT COUNT(*) FROM tags t WHERE t.owner_id = posts.id) WHERE store_id = ? AND id = ?'],
  ['tags', 'DELETE FROM posts WHERE store_id = ? AND id IN (SELECT owner_id FROM tags)'],
];

test('every mention of a store’s table is confined, in either engine’s quoting', () => {
  for (const sql of passes) assert.doesNotThrow(() => guard.assertScoped(sql), sql);
  for (const [table, sql] of refused) {
    for (const quoted of [sql, sql.replace(/\b(posts|blogs|tags|store_id)\b/g, '`$1`'), sql.replace(/\b(posts|blogs|tags|store_id)\b/g, '"$1"')]) {
      assert.throws(() => guard.assertScoped(quoted), (error) => error instanceof UnscopedQueryError && error.table === table, quoted);
      // Judged before, and no safer for it.
      assert.throws(() => guard.assertScoped(quoted), UnscopedQueryError);
    }
  }
  assert.deepEqual(tableReferences('SELECT 1'), []);
});

test('a running installation is told, and goes on', () => {
  const told = [];
  const lenient = new QueryGuard({ storeScopedTables, enforce: true, everyTable: 'report', onViolation: ({ table }) => told.push(table) });
  lenient.assertScoped(refused[2][1]);
  lenient.assertScoped(refused[2][1]);
  assert.deepEqual(told, ['blogs']);
  // What names no store at all is refused there too.
  assert.throws(() => lenient.assertScoped('SELECT id FROM posts'), UnscopedQueryError);
});

test('what the adapter writes is confined table by table, without being asked', () => {
  for (const dialect of [mysqlDialect, postgresDialect]) {
    const query = new Query({ query: async () => [] }, dialect, { storeScopedTables });
    const statements = withRequestContext(storefrontContext('store_7'), () => [
      query.table('posts', { alias: 'p' }).join('blogs', compare(col('b.id'), '=', col('p.blog_id')), 'b').toSelect(),
      query.table('posts', { alias: 'p' }).leftJoin('blogs', compare(col('blogs.id'), '=', col('p.blog_id'))).toSelect(),
      query.table('posts', { alias: 'p' }).whereCondition(exists(query.table('tags', { alias: 't' }).select('t.id'))).toSelect(),
      query.table('posts', { alias: 'p' }).whereCondition(exists(query.table('tags').select('id'), true)).toCount(),
      query.table('posts').whereCondition(exists(query.table('tags', { alias: 't' }).select('t.id'))).toUpdate({ title: 'x' }),
      query.table('posts').whereCondition(exists(query.table('tags', { alias: 't' }).select('t.id'))).toDelete(),
    ]);
    for (const { sql, parameters } of statements) {
      assert.doesNotThrow(() => guard.assertScoped(sql), sql);
      assert.equal(parameters.filter((value) => value === 'store_7').length, 2, sql);
    }
  }
});

test('a table of the platform joins nothing by itself', () => {
  const query = new Query({ query: async () => [] }, mysqlDialect, { storeScopedTables });
  const { sql } = query.table('stores', { scope: 'none', alias: 's' }).join('posts', compare(col('p.id'), '=', col('s.id')), 'p').toSelect();
  assert.doesNotMatch(sql, /store_id/);
});

test('the platform, asked on purpose, may read across stores with one named', () => {
  const across = 'SELECT b.id FROM blogs b JOIN posts p ON p.blog_id = b.id WHERE b.store_id IN (?, ?)';
  assert.throws(() => guard.assertScoped(across), UnscopedQueryError);
  withRequestContext({ ...storefrontContext('store_7'), storeId: null, accessType: 'platform' }, () => guard.assertScoped(across));
});

/** The guard an installation gets, and what it prints and keeps. */
function installed(production) {
  const lines = [];
  const kept = [];
  const guard = guardFor({
    production, dialect: mysqlDialect, storeScopedTables,
    onViolation: isolationLog({ say: (line) => lines.push(line), keep: async (finding) => kept.push(finding) }),
  });
  return { guard, lines, kept };
}

test('production still refuses a statement that names no store, of every kind', () => {
  const { guard, lines, kept } = installed(true);
  const none = [
    'SELECT id FROM posts', 'SELECT id FROM posts WHERE id = ?', 'UPDATE posts SET title = ? WHERE id = ?',
    'DELETE FROM posts WHERE id = ?', 'INSERT INTO posts (id) VALUES (?)', 'SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id',
  ];
  for (const sql of none) {
    for (let again = 0; again < 1_000; again += 1) assert.throws(() => guard.assertScoped(sql), UnscopedQueryError, sql);
  }
  assert.equal(lines.length, 1, 'one place, one line, however often');
  assert.match(lines[0], /^\[isolation\] .*asks for "posts" .*It was refused/);
  assert.equal(kept.length, 1);
});

test('production runs what names a store for one table only, and says where, without the statement', () => {
  const { guard, lines, kept } = installed(true);
  for (let again = 0; again < 1_000; again += 1) {
    guard.assertScoped(`SELECT p.id FROM posts p JOIN blogs b ON b.id = p.blog_id WHERE p.store_id = ? AND p.title = 'a-secret-${again}'`);
  }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /asks for "blogs" .*It ran/);
  assert.doesNotMatch(lines[0], /a-secret|SELECT|title/);
  assert.deepEqual(kept.map(({ table, refused }) => [table, refused]), [['blogs', false]]);

  const development = installed(false);
  assert.throws(() => development.guard.assertScoped(refused[2][1]), UnscopedQueryError);
});

test('the place is whoever asked the query layer', () => {
  const at = (path) => `    at async Thing.of (/srv/app/apps/api/dist/${path}:12:9)`;
  assert.equal(
    placeOf(['UnscopedQueryError: x', at('core/tenant-context/query-guard.js'), at('core/query/builder.js'), at('modules/content/a.js'), at('main.js')].join('\n')),
    'Thing.of (modules/content/a.js:12)',
  );
  assert.equal(placeOf('Error: x\n    at file:///srv/apps/api/dist/main.js:3:1'), 'main.js:3');
  assert.equal(placeOf(''), 'A place that could not be told');
});
