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

import { joinable } from '../../../../dist/core/database/index.js';
import { exists } from '../../../../dist/core/query/index.js';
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

// --- transactions -----------------------------------------------------------

/** A runner that can open a session, recording what happened to it. */
const transactional = () => {
  const events = [];
  const runner = {
    events,
    query: async () => [],
    execute: async () => ({ affectedRows: 1 }),
    begin: async () => {
      events.push('begin');
      return {
        query: async (sql) => {
          events.push(`query:${sql.slice(0, 6)}`);
          return [];
        },
        execute: async (sql) => {
          events.push(`execute:${sql.slice(0, 6)}`);
          return { affectedRows: 1 };
        },
        commit: async () => events.push('commit'),
        rollback: async () => events.push('rollback'),
      };
    },
  };
  return runner;
};

const txAdapter = (runner) =>
  new Query(runner, mysqlDialect, { storeScopedTables: ['gift_cards'] });

test('a transaction commits when the body returns', async () => {
  const runner = transactional();

  const result = await withRequestContext(storefrontContext('s1'), () =>
    txAdapter(runner).transaction(async (tx) => {
      await tx.table('gift_cards').where('id', 'a').update({ note: 'x' });
      return 'done';
    }),
  );

  assert.equal(result, 'done');
  assert.deepEqual(runner.events, ['begin', 'execute:UPDATE', 'commit']);
});

test('a transaction rolls back when the body throws, and rethrows', async () => {
  /**
   * The rollback must happen AND the original error must survive: swallowing it
   * would leave a caller believing a write succeeded because nothing was thrown.
   */
  const runner = transactional();

  await assert.rejects(
    () =>
      withRequestContext(storefrontContext('s1'), () =>
        txAdapter(runner).transaction(async (tx) => {
          await tx.table('gift_cards').where('id', 'a').update({ note: 'x' });
          throw new Error('the order could not be written');
        }),
      ),
    /the order could not be written/,
  );

  assert.deepEqual(runner.events, ['begin', 'execute:UPDATE', 'rollback']);
});

test('statements inside a transaction are still tenant-scoped', async () => {
  // The session is a different executor; the scope must follow it there.
  const runner = transactional();
  let seen;
  runner.begin = async () => ({
    query: async () => [],
    execute: async (sql, parameters) => {
      seen = { sql, parameters };
      return { affectedRows: 1 };
    },
    commit: async () => {},
    rollback: async () => {},
  });

  await withRequestContext(storefrontContext('store_9'), () =>
    txAdapter(runner).transaction((tx) =>
      tx.table('gift_cards').where('id', 'a').update({ note: 'x' }),
    ),
  );

  assert.match(seen.sql, /`store_id` = \?/);
  assert.ok(seen.parameters.includes('store_9'), seen.parameters);
});

test('a runner that cannot transact refuses loudly rather than pretending', async () => {
  /**
   * The alternative — running the body against the pool and not rolling back —
   * would give a caller an atomicity that was never there.
   */
  await assert.rejects(
    () =>
      withRequestContext(storefrontContext('s1'), () =>
        adapter().transaction(async () => 'never reached'),
      ),
    (error) => error instanceof QueryAdapterError && /cannot open a transaction/.test(error.message),
  );
});

// --- the tenant on a write that has no WHERE --------------------------------

test('an INSERT into a scoped table carries the tenant in its VALUES', () => {
  /**
   * A WHERE constrains a read, an update and a delete — and does nothing at all
   * for an INSERT. That was a real hole: the first repository migrated onto the
   * adapter produced a checkout row with no tenant on it, and only the
   * QueryGuard refusing the statement made it visible.
   */
  const statement = withRequestContext(storefrontContext('store_7'), () =>
    adapter().table('gift_cards').toInsert([{ id: 'gc1', balance_minor: 500 }]),
  );

  assert.match(statement.sql, /`store_id`/, statement.sql);
  assert.ok(statement.parameters.includes('store_7'), statement.parameters);
});

test('an insert naming another tenant is refused, not silently corrected', () => {
  /**
   * Overwriting it would hide the attempt rather than stop it. A row belongs to
   * the caller's store, not to one the caller chose.
   */
  assert.throws(
    () =>
      withRequestContext(storefrontContext('store_7'), () =>
        adapter().table('gift_cards').toInsert([{ id: 'gc1', store_id: 'somebody-else' }]),
      ),
    (error) => error instanceof QueryAdapterError && /different tenant/.test(error.message),
  );
});

test('naming the same tenant explicitly is fine', () => {
  const statement = withRequestContext(storefrontContext('store_7'), () =>
    adapter().table('gift_cards').toInsert([{ id: 'gc1', store_id: 'store_7' }]),
  );
  assert.equal(statement.parameters.filter((value) => value === 'store_7').length, 1);
});

test('an unscoped table inserts exactly what it was given', () => {
  const statement = adapter()
    .table('stores', { scope: 'none' })
    .toInsert([{ id: 's1', handle: 'demo' }]);
  assert.ok(!statement.sql.includes('store_id'), statement.sql);
});

test('a subquery is confined to the store itself, whatever stands around it', () => {
  withRequestContext(storefrontContext('store_7'), () => {
    const query = adapter();
    const inner = (alias) => query.table('gift_cards', alias ? { alias } : {}).select('id');
    const around = (subquery) =>
      query.table('orders', { alias: 'o' }).select('id').whereCondition(exists(subquery)).toSelect();
    const { sql, parameters } = around(inner('g'));
    assert.match(sql, /EXISTS \(SELECT `g`\.`id` FROM `gift_cards` `g` WHERE \(`g`\.`store_id` = \?\)\)/);
    assert.match(sql, /`o`\.`store_id` = \?/);
    assert.deepEqual(parameters, ['store_7', 'store_7']);
    assert.match(around(inner()).sql, /FROM `gift_cards` WHERE \(`store_id` = \?\)/);
  });
});

test('rows are held for a transaction in each engine’s own words', () => {
  const held = (how, dialect) =>
    adapter(recorder(), dialect).table('stores', { scope: 'none' })[how]().toSelect().sql.split('`stores`').at(-1).split('"stores"').at(-1).trim();
  assert.deepEqual(
    ['forUpdate', 'forShare'].flatMap((how) => [mysqlDialect, postgresDialect].map((dialect) => held(how, dialect))),
    ['FOR UPDATE', 'FOR UPDATE', 'LOCK IN SHARE MODE', 'FOR SHARE'],
  );
});

/** Says in which transaction each statement ran; 0 is none. */
const sessions = () => {
  const log = [];
  let begun = 0;
  const of = (session) => ({
    query: async (sql) => (log.push([session, sql.split(' ')[0]]), []),
    execute: async (sql) => (log.push([session, sql.split(' ')[0]]), { affectedRows: 1 }),
  });
  return {
    log,
    ...of(0),
    begin: async () => {
      begun += 1;
      const session = begun;
      return {
        ...of(session),
        commit: async () => void log.push([session, 'commit']),
        rollback: async () => void log.push([session, 'rollback']),
      };
    },
  };
};

test('what is written inside "together" is one transaction, whoever writes it', async () => {
  const runner = sessions();
  const shared = joinable(runner);
  const [one, other] = [adapter(shared), adapter(shared)];
  const save = (query) => query.table('stores', { scope: 'none' }).insert([{ id: 'a' }]);

  await one.together(async () => {
    await save(one);
    await other.transaction((tx) => save(tx));
    await one.together(() => save(other));
  });
  await save(other);
  assert.deepEqual(runner.log, [[1, 'INSERT'], [1, 'INSERT'], [1, 'INSERT'], [1, 'commit'], [0, 'INSERT']]);

  runner.log.length = 0;
  await assert.rejects(one.together(async () => { await save(other); throw new Error('no'); }), /no/);
  // Swallowing the failure of a part must not keep the rest of it.
  await assert.rejects(one.together(async () => {
    await other.transaction(async () => { throw new Error('part'); }).catch(() => {});
    await save(one);
  }), /undone/);
  assert.deepEqual(runner.log.map(([, what]) => what), ['INSERT', 'rollback', 'INSERT', 'rollback']);
});

test('work still running after the transaction does not reach its connection', async () => {
  const runner = sessions();
  const query = adapter(joinable(runner));
  let late;
  await query.together(async () => {
    late = new Promise((resolve) => setTimeout(resolve, 5)).then(() => query.table('stores', { scope: 'none' }).get());
  });
  await late;
  assert.deepEqual(runner.log, [[1, 'commit'], [0, 'SELECT']]);
});
