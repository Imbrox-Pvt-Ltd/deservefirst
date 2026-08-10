/**
 * Storefront · tests/catalogue-counts.test.mjs
 * How much catalogue there is, as the shop and collection objects report it.
 *
 * These are read by anonymous visitors, so the interesting assertion is not the
 * arithmetic — it is that a draft product is never counted. A count that
 * included unpublished rows would tell a shopper how many products they are not
 * allowed to see, which is a leak dressed up as a number.
 *
 * Assertions are on the generated SQL for the same reason as the collection
 * membership tests: the failure that keeps recurring is values bound out of
 * placeholder order, which produces a plausible-looking empty result and throws
 * nothing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';

import { guardedRecorder } from './support/guarded-recorder.mjs';
import { test } from 'node:test';

import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { withRequestContext, storefrontContext } from '../../../dist/core/tenant-context/index.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { createDropContext, shopDrop } from '../../../dist/storefront/domain/index.js';

const STORE = 'store_1';

/**
 * Through `guardedRecorder`: the storefront's doubles run under the same
 * QueryGuard the server does, so a count that forgets its store is a failing
 * test here rather than a 500 in production (B31-002).
 */
const recorder = (rows = []) => guardedRecorder(rows);

const run = (fn, rows) => {
  const { seen, executor } = recorder(rows);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => fn(data)).then((value) => ({
    seen,
    value,
  }));
};

test('a draft product is never counted', async () => {
  const { seen } = await run((data) => data.productCount(), [{ n: 3 }]);
  // `active` is a BOUND value now rather than a literal in the text — the
  // adapter emits no literals — so the rule is read off the parameters.
  assert.match(seen[0].sql, /`status` = \?/);
  assert.match(seen[0].sql, /`deleted_at` IS NULL/);
  assert.deepEqual(
    seen[0].parameters,
    [STORE, 'active'],
    'scoped to one store, and to published products',
  );
});

test('collections are counted without inventing a publication rule', async () => {
  /**
   * There is no `status` column on a collection — a collection is visible
   * because it exists. Filtering on a status the admin does not have would
   * hide every collection ever made.
   */
  const { seen } = await run((data) => data.collectionCount(), [{ n: 7 }]);
  assert.ok(!seen[0].sql.includes('status'), seen[0].sql);
  assert.match(seen[0].sql, /`deleted_at` IS NULL/);
});

test('a product with no vendor is not a vendor called ""', async () => {
  /**
   * Themes render these as links. A blank entry draws one that points nowhere
   * and matches nothing.
   */
  const { seen, value } = await run((data) => data.productVendors(), [
    { value: 'Atelier' },
    { value: 'Other Co' },
  ]);
  assert.match(seen[0].sql, /`vendor` IS NOT NULL/);
  assert.match(seen[0].sql, /`vendor` <> \?/);
  assert.ok(seen[0].parameters.includes(''), 'the empty string is bound, not written');
  assert.deepEqual(value, ['Atelier', 'Other Co']);
});

test('types and vendors are only ever taken from published products', async () => {
  for (const call of [(data) => data.productTypes(), (data) => data.productVendors()]) {
    const { seen } = await run(call, []);
    assert.match(seen[0].sql, /`status` = \?/);
    assert.ok(seen[0].parameters.includes('active'), seen[0].parameters);
  }
});

test('a collection’s vendors come from its membership, not the whole store', async () => {
  /**
   * Two queries: the collection's rule, then the products inside it. A single
   * query over `products` would list every vendor in the store under the name
   * of one collection.
   */
  const { seen } = await run(
    (data) => data.productVendorsOfCollection('col_1'),
    [{ type: 'manual', match: 'all', conditions: '[]', exclusions: '[]', product_ids: '["p1"]' }],
  );
  assert.equal(seen.length, 2);
  assert.match(seen[1].sql, /`id` IN \(/, 'narrowed to the collection’s members');
  /**
   * The store is no longer first, and that is the assertion rather than a
   * concession: the projection `COALESCE(p.vendor, '')` is written before the
   * WHERE clause, so its default binds before the store does — and the same
   * default binds a second time for the GROUP BY, which repeats the expression.
   * Values in text order is the rule; "store first" was only ever the shape
   * that rule happened to take when nothing was projected.
   */
  assert.deepEqual(
    seen[1].parameters,
    ['', STORE, 'active', 'p1', ''],
    'the projection’s default, then the row filter, then the GROUP BY’s copy',
  );
  const sql = seen[1].sql;
  assert.ok(sql.indexOf('COALESCE') < sql.indexOf('WHERE'), 'which is the order the SQL reads');
});

test('a collection that does not exist has no vendors rather than all of them', async () => {
  const { seen, value } = await run((data) => data.productVendorsOfCollection('missing'), []);
  assert.equal(seen.length, 1, 'the product query is never run');
  assert.deepEqual(value, []);
});

test('the shop object reports the counts it is given', async () => {
  const context = createDropContext({
    currency: 'USD', locale: 'en', baseUrl: 'https://x.test',
    load: {
      productCount: async () => 4,
      collectionCount: async () => 7,
      productTypes: async () => ['Shirts'],
      productVendors: async () => ['Atelier'],
    },
  });

  const shop = shopDrop({ id: 's', handle: 'demo', name: 'Demo', domain: 'x.test', currency: 'USD' }, context);
  assert.equal(await shop.products_count, 4);
  assert.equal(await shop.collections_count, 7);
  assert.deepEqual(await shop.types, ['Shirts']);
  assert.deepEqual(await shop.vendors, ['Atelier']);
});

test('a shop with no loaders reports nothing rather than throwing', async () => {
  /**
   * The theme editor renders without a database behind it, and a missing
   * loader has to mean "nothing" rather than an accessor that takes the
   * surrounding section down with it.
   */
  const bare = createDropContext({
    currency: 'USD', locale: 'en', baseUrl: 'https://x.test', load: {},
  });
  const shop = shopDrop({ id: 's', handle: 'demo', name: 'Demo', domain: 'x.test', currency: 'USD' }, bare);
  assert.equal(await shop.products_count, 0);
  assert.equal(await shop.collections_count, 0);
  assert.deepEqual(await shop.types, []);
  assert.deepEqual(await shop.vendors, []);
});
