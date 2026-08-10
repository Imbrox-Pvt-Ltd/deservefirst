/**
 * Core · query/tests/for-store.test.mjs
 * Scoping to a store the caller names, for work that happens outside a request.
 *
 * The adapter takes the tenant from the ambient request context, which is right
 * for every statement a request produces and impossible for the ones it does
 * not. A job paging through a store's rows has no request. Neither does an
 * event subscriber acting on the store named in the envelope — and that is not
 * hypothetical: renaming a PRODUCT records a redirect from a subscriber, which
 * is why renaming a product used to break every link to it while renaming a
 * page did not.
 *
 * The shape that matters is that `forStore` is not a way AROUND scope. It
 * supplies the same tenant the context would have, to the same two places — the
 * WHERE of a read and the VALUES of an insert — and keeps every other refusal.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Query } from '../../../../dist/core/query/index.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import {
  withRequestContext,
  storefrontContext,
} from '../../../../dist/core/tenant-context/index.js';

const RUNNER = {
  query: async () => [],
  execute: async () => ({ affectedRows: 1 }),
};

const adapter = () => new Query(RUNNER, mysqlDialect, { storeScopedTables: ['gift_cards'] });

test('a read is confined to the named store, with no context at all', () => {
  // No `withRequestContext` anywhere in this test — that is the point.
  const statement = adapter().forStore('store_from_envelope').table('gift_cards').toSelect();

  assert.match(statement.sql, /`store_id` = \?/, statement.sql);
  assert.deepEqual(statement.parameters, ['store_from_envelope']);
});

test('an insert carries the named store in its VALUES', () => {
  /**
   * The half a `where` cannot do. An INSERT has no WHERE, so a repository that
   * scoped by predicate alone wrote rows with no tenant on them — B28-003.
   */
  const statement = adapter()
    .forStore('store_from_envelope')
    .table('gift_cards')
    .toInsert([{ id: 'g1' }]);

  assert.match(statement.sql, /`store_id`/, statement.sql);
  assert.ok(statement.parameters.includes('store_from_envelope'), statement.parameters);
});

test('a row naming a different tenant is still refused', () => {
  /**
   * `forStore` says which tenant, not whether to check. A caller that names one
   * store and then writes another's id into the row is refused exactly as it is
   * inside a request.
   */
  assert.throws(
    () => adapter().forStore('store_a').table('gift_cards').toInsert([{ id: 'g1', store_id: 'store_b' }]),
    /different tenant/,
  );
});

test('a table nobody declared scoped is refused, not quietly unscoped', () => {
  /**
   * `forStore` supplies a tenant to the tables the adapter scopes; it does not
   * make an undeclared table scoped, and since B32-002 it does not silently
   * pass one through either. The refusal is the same one `table()` makes
   * everywhere — naming the table it was refused, so the fix is to declare it
   * or to say `scope: 'none'` and mean it.
   */
  assert.throws(
    () => adapter().forStore('store_a').table('some_other_table').toSelect(),
    /not declared scoped/,
  );

  // And saying so explicitly still works, from inside `forStore` as anywhere.
  const opted = adapter()
    .forStore('store_a')
    .table('some_other_table', { scope: 'none' })
    .toSelect();
  assert.ok(!opted.sql.includes('store_id'), opted.sql);
});

test('the named store wins over an ambient one', async () => {
  /**
   * A subscriber can run inside some other request's context — a webhook
   * delivery, a fan-out — and the envelope's store is the correct answer there,
   * not the ambient one. Silently preferring the context would write the row
   * into whichever store happened to be in scope.
   */
  await withRequestContext(storefrontContext('ambient_store'), async () => {
    const named = adapter().forStore('envelope_store').table('gift_cards').toSelect();
    assert.deepEqual(named.parameters, ['envelope_store']);

    // And without `forStore`, the ambient one still applies.
    const plain = adapter().table('gift_cards').toSelect();
    assert.deepEqual(plain.parameters, ['ambient_store']);
  });
});

test('a transaction opened by a job keeps the job’s store', async () => {
  /**
   * The scope has to survive `transaction()`, or the first statement inside one
   * asks a context the job does not have and throws — turning "no ambient
   * tenant" into a runtime failure at the least convenient moment.
   */
  const session = {
    query: async () => [],
    execute: async () => ({ affectedRows: 1 }),
    commit: async () => {},
    rollback: async () => {},
  };
  const runner = { ...RUNNER, begin: async () => session };
  const query = new Query(runner, mysqlDialect, { storeScopedTables: ['gift_cards'] });

  const inside = await query
    .forStore('envelope_store')
    .transaction(async (tx) => tx.table('gift_cards').toSelect());

  assert.deepEqual(inside.parameters, ['envelope_store']);
});
