/**
 * apps/api · tests/redirect-upgrade-postgres.test.mjs
 * The step that brings old redirects to one spelling, on the other database.
 *
 * `redirect-upgrade.e2e.test.mjs` proves the same through `platform migrate`,
 * which speaks MySQL only, and through a visitor's request.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { writeOneRedirectSpelling } from '../dist/storefront/infrastructure/one-redirect-spelling.js';
import { postgresSchema } from './own-postgres.mjs';

const { skip, executor, insert, create, drop } = postgresSchema('redirect_upgrade', ['url_redirects']);
const query = new Query(executor, postgresDialect, { storeScopedTables: [] });
const long = `/${'%'.repeat(200)}`;

before(() => {
  if (skip) return;
  create();
  for (const [id, store_id, path, target] of [
    ['r1', 'one', '/%e6%97%a5%e6%9c%ac 語', '/japanese'],
    ['r2', 'one', '/%61bout', '/encoded'],
    ['r3', 'one', '/about', '/plain'],
    ['r4', 'two', '/%61bout', '/theirs'],
    // Written out it is longer than the column, so it stays as it is.
    ['r5', 'two', long, '/long'],
  ]) insert('url_redirects', { id, store_id, path, target, created_by_system: false, version: 1 });
});
after(drop);

test('one spelling for each address, in each store, once', { skip }, async () => {
  const live = async () =>
    (await query.table('url_redirects', { scope: 'none' }).select('id', 'path').whereNull('deleted_at').orderBy('id', 'ASC').get())
      .map(({ id, path }) => [id, path]);
  assert.deepEqual(await writeOneRedirectSpelling(query), { rewritten: 2, retired: 1 });
  const now = [['r1', '/日本 語'], ['r3', '/about'], ['r4', '/about'], ['r5', long]];
  assert.deepEqual(await live(), now);
  assert.deepEqual(await writeOneRedirectSpelling(query), { rewritten: 0, retired: 0 });
  assert.deepEqual(await live(), now);
});
