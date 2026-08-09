/**
 * Core · query/tests/query.test.mjs
 * Tenant scope, mass assignment, and the graph read.
 *
 * The tests that matter here are the ones about what a caller CANNOT do: reach
 * a store-scoped table without a store, or set a tenant from a request body.
 * §4.10 asks for scope to be *injected* rather than remembered, and the only
 * way to show that is to prove a repository which forgets still gets it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { mysqlDialect, postgresDialect } from '../../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../../dist/core/query/query.js';
import { QueryAdapterError } from '../../../../dist/core/query/builder.js';
import { applyMassAssignment, assertAssignable } from '../../../../dist/core/query/model.js';
import { encodeCursor } from '../../../../dist/core/query/graph.js';
import {
  storefrontContext,
  withRequestContext,
  platformContext,
} from '../../../../dist/core/tenant-context/index.js';

const recorder = () => {
  const calls = [];
  return {
    calls,
    query: async (sql, parameters) => {
      calls.push({ sql, parameters });
      return [];
    },
    execute: async (sql, parameters) => {
      calls.push({ sql, parameters });
      return { affectedRows: 1 };
    },
  };
};

const adapter = (runner = recorder(), dialect = mysqlDialect) =>
  new Query(runner, dialect, {
    storeScopedTables: ['gift_cards', 'orders'],
    organizationScopedTables: ['catalogs'],
  });

// --- tenant scope, injected -------------------------------------------------

test('a store-scoped table gets its store predicate without being asked', () => {
  /**
   * §4.10: "the adapter INJECTS store/org scope from ambient context —
   * repositories do not remember to add store_id by habit alone."
   *
   * Nothing in this call mentions a store. The predicate is there anyway.
   */
  const statement = withRequestContext(storefrontContext('store_7'), () =>
    adapter().table('gift_cards').where('id', 'gc1').toSelect(),
  );

  assert.match(statement.sql, /`store_id` = \?/);
  assert.deepEqual(statement.parameters, ['store_7', 'gc1']);
});

test('the store predicate comes FIRST, so bind order still follows the text', () => {
  const statement = withRequestContext(storefrontContext('store_7'), () =>
    adapter().table('gift_cards').where('id', 'gc1').toSelect(),
  );
  assert.ok(statement.sql.indexOf('store_id') < statement.sql.indexOf('`id`'), statement.sql);
});

test('an organisation-scoped table gets its organisation predicate', () => {
  const statement = withRequestContext(
    { ...platformContext(), organizationId: 'org_3' },
    () => adapter().table('catalogs').where('id', 'c1').toSelect(),
  );
  assert.match(statement.sql, /`organization_id` = \?/);
  assert.deepEqual(statement.parameters, ['org_3', 'c1']);
});

test('a store-scoped read with no store in context is refused, not run unscoped', () => {
  /**
   * The alternative — running it without the predicate — is precisely the
   * cross-tenant read the guard exists to stop, and it would look like a
   * working query returning "extra" rows.
   */
  assert.throws(
    () => withRequestContext(platformContext(), () => adapter().table('gift_cards').toSelect()),
    (error) => error instanceof QueryAdapterError && /nothing in this request said which one/i.test(error.message),
  );
});

test('an unscoped table is left alone', () => {
  const statement = adapter().table('stores', { scope: 'none' }).where('handle', 'demo').toSelect();
  assert.ok(!statement.sql.includes('store_id'), statement.sql);
});

test('escaping the scope is a word somebody has to type', () => {
  // The cross-tenant reads this platform genuinely has — which store owns this
  // hostname — are legitimate, and are also the ones worth being explicit about.
  const statement = adapter().table('gift_cards', { scope: 'none' }).where('id', 'x').toSelect();
  assert.ok(!statement.sql.includes('store_id'), statement.sql);
});

test('a write to a scoped table carries the tenant too', () => {
  const statement = withRequestContext(storefrontContext('store_7'), () =>
    adapter().table('gift_cards').where('id', 'gc1').toUpdate({ status: 'used' }),
  );
  assert.match(statement.sql, /WHERE.*`store_id` = \?/s);
  assert.deepEqual(statement.parameters, ['used', 'store_7', 'gc1']);
});

// --- mass assignment --------------------------------------------------------

const spec = { table: 'gift_cards', fillable: ['note', 'expires_at'] };

test('only fillable attributes survive', () => {
  const { accepted, rejected } = applyMassAssignment(spec, {
    note: 'a gift',
    expires_at: null,
    balance_minor: 999999,
  });

  assert.deepEqual(accepted, { note: 'a gift', expires_at: null });
  assert.deepEqual(rejected, ['balance_minor']);
});

test('identity, tenancy and the version token are never fillable', () => {
  /**
   * The failure this prevents is not "unexpected field saved". It is a request
   * writing itself into another shop, or claiming to have read a version it
   * never read.
   */
  const permissive = { table: 'gift_cards', guarded: [] };
  const { accepted, rejected } = applyMassAssignment(permissive, {
    id: 'chosen-by-caller',
    store_id: 'somebody-elses-store',
    version: 99,
    created_at: 'yesterday',
    note: 'fine',
  });

  assert.deepEqual(accepted, { note: 'fine' });
  assert.deepEqual(rejected.sort(), ['created_at', 'id', 'store_id', 'version']);
});

test('a model must declare one list or the other', () => {
  // A model that accepts anything is how a request sets its own tenant.
  assert.throws(() => applyMassAssignment({ table: 'x' }, { a: 1 }), QueryAdapterError);
  assert.throws(
    () => applyMassAssignment({ table: 'x', fillable: ['a'], guarded: ['b'] }, { a: 1 }),
    QueryAdapterError,
  );
});

test('assertAssignable refuses rather than silently dropping', () => {
  // An API that accepts `{ storeId }` and ignores it looks like it worked.
  assert.throws(
    () => assertAssignable(spec, { note: 'ok', store_id: 'x' }),
    /cannot be set on gift_cards/,
  );
  assert.deepEqual(assertAssignable(spec, { note: 'ok' }), { note: 'ok' });
});

test('a versioned update refuses when the version moved, and says so', async () => {
  const runner = recorder();
  runner.execute = async () => ({ affectedRows: 0 });

  const ok = await withRequestContext(storefrontContext('store_7'), () =>
    adapter(runner).model(spec).updateVersioned('gc1', 4, { note: 'changed' }),
  );

  assert.equal(ok, false, 'a lost update must not report success');
});

test('a versioned update bumps the version in the same statement', async () => {
  const runner = recorder();
  await withRequestContext(storefrontContext('store_7'), () =>
    adapter(runner).model(spec).updateVersioned('gc1', 4, { note: 'changed' }),
  );

  const { sql, parameters } = runner.calls[0];
  assert.match(sql, /`version` = \?/);
  assert.ok(parameters.includes(5), parameters);
  // And the old version is the guard, in the WHERE.
  assert.match(sql, /WHERE.*`version` = \?/s);
});

// --- graph read -------------------------------------------------------------

const resource = {
  name: 'GiftCard',
  entity: 'GiftCard',
  pluralName: 'GiftCards',
  urlSegment: 'gift_cards',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'lastFour', type: 'string', searchable: true },
    { name: 'balance', type: 'money' },
    { name: 'status', type: 'enum', values: ['active'], filterable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list'],
  permissions: { read: 'r', write: 'w' },
};

test('the graph read projects declared fields, and money as its column pair', async () => {
  /**
   * `SELECT *` would serve whatever the table happens to hold, including
   * columns a resource deliberately does not expose. And money is two columns —
   * a lone amount loses the currency (§15.2).
   */
  const runner = recorder();
  await withRequestContext(storefrontContext('store_7'), () =>
    adapter(runner).graph({ resource, fields: ['lastFour', 'balance'] }),
  );

  const { sql } = runner.calls[0];
  assert.match(sql, /`balance_amount_minor`/);
  assert.match(sql, /`balance_currency`/);
  assert.ok(!sql.includes('SELECT *'), sql);
});

test('a field nobody declared is refused, naming the manifest', async () => {
  await assert.rejects(
    () =>
      withRequestContext(storefrontContext('s1'), () =>
        adapter().graph({ resource, fields: ['secretColumn'] }),
      ),
    /is not a field on GiftCard/,
  );
});

test('the graph read is tenant-scoped and skips soft-deleted rows', async () => {
  const runner = recorder();
  await withRequestContext(storefrontContext('store_7'), () =>
    adapter(runner).graph({ resource }),
  );

  const { sql, parameters } = runner.calls[0];
  assert.match(sql, /`store_id` = \?/);
  assert.match(sql, /`deleted_at` IS NULL/);
  assert.equal(parameters[0], 'store_7');
});

test('paging is keyset and breaks ties on the id', async () => {
  /**
   * An offset page re-reads what it skips and shifts under inserts, so page 2
   * can repeat a row from page 1. And a sort column alone is not unique — a
   * page boundary landing mid-tie drops rows silently.
   */
  const runner = recorder();
  await withRequestContext(storefrontContext('s1'), () =>
    adapter(runner).graph({
      resource,
      sort: { field: 'createdAt', direction: 'DESC' },
      after: encodeCursor('2026-08-01T00:00:00.000Z', 'gc_9'),
      first: 20,
    }),
  );

  const { sql, parameters } = runner.calls[0];
  assert.match(sql, /ORDER BY `created_at` DESC, `id` DESC/);
  assert.ok(!sql.includes('OFFSET'), sql);
  // One more than asked, to know whether a next page exists without a COUNT.
  assert.ok(parameters.includes(21), parameters);
  // The tie-break really is in the predicate.
  assert.match(sql, /`created_at` = \?.*`id` < \?/s);
});

test('a filter on a money field compares the AMOUNT, not the currency', async () => {
  // Comparing a number against the currency column matches nothing and reports
  // it as "no results".
  const runner = recorder();
  await withRequestContext(storefrontContext('s1'), () =>
    adapter(runner).graph({ resource, filters: { balance: { gte: 1000 } } }),
  );
  assert.match(runner.calls[0].sql, /`balance_amount_minor` >= \?/);
});

test('a list filter becomes an IN, and search spans the searchable fields', async () => {
  const runner = recorder();
  await withRequestContext(storefrontContext('s1'), () =>
    adapter(runner).graph({ resource, filters: { status: ['active', 'used'] }, search: '46V5' }),
  );

  const { sql, parameters } = runner.calls[0];
  assert.match(sql, /`status` IN \(\?, \?\)/);
  assert.ok(parameters.includes('%46V5%'), parameters);
});

test('a cursor this platform did not issue is refused', async () => {
  await assert.rejects(
    () =>
      withRequestContext(storefrontContext('s1'), () =>
        adapter().graph({ resource, after: 'not-a-cursor' }),
      ),
    /not one this platform issued/,
  );
});

test('the graph read spells itself for Postgres too', async () => {
  const runner = recorder();
  await withRequestContext(storefrontContext('store_7'), () =>
    adapter(runner, postgresDialect).graph({ resource, fields: ['lastFour'] }),
  );
  assert.match(runner.calls[0].sql, /"store_id" = \$1/);
});
