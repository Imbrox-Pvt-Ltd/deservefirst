/**
 * Core · query/tests/builder.test.mjs
 * The Query Adapter, compiled against both dialects.
 *
 * Every test here runs the same builder call twice — once as Postgres, once as
 * MySQL — because the adapter's whole claim is that a module says one thing and
 * gets the right spelling on either engine. A test that only checked MySQL
 * would pass while the Postgres return (ADR 0002) quietly broke.
 *
 * The tests to read first are the SET-order ones. They are the reason this
 * layer exists: B26-002 destroyed gift-card balances because MySQL evaluates a
 * `SET` list left to right and Postgres does not, and no amount of care in a
 * module could have made that visible.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mysqlDialect,
  postgresDialect,
} from '../../../../dist/core/list-engine/dialect.js';
import {
  QueryAdapterError,
  TableQuery,
} from '../../../../dist/core/query/builder.js';
import {
  as,
  caseWhen,
  coalesce,
  col,
  compare,
  count,
  escapeLikeTerm,
  exists,
  like,
  lower,
  now,
  or,
  sub,
  sum,
} from '../../../../dist/core/query/expression.js';

/** A runner that records rather than connects. */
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

/** Runs one builder against both dialects and hands back both statements. */
const both = (build) => ({
  pg: build(new TableQuery(recorder(), postgresDialect, 'gift_cards')),
  my: build(new TableQuery(recorder(), mysqlDialect, 'gift_cards')),
});

// --- placeholders and quoting ----------------------------------------------

test('the same call spells itself for each engine', () => {
  const { pg, my } = both((q) => q.select('id').where('store_id', 's1').toSelect());

  assert.equal(pg.sql, 'SELECT "id" FROM "gift_cards" WHERE ("store_id" = $1)');
  assert.equal(my.sql, 'SELECT `id` FROM `gift_cards` WHERE (`store_id` = ?)');
  assert.deepEqual(pg.parameters, ['s1']);
  assert.deepEqual(my.parameters, ['s1']);
});

test('values bind in the order they are written, everywhere they can appear', () => {
  /**
   * B19-002's whole class. On MySQL every `?` takes the next parameter in
   * TEXTUAL order, so a statement whose values were collected in a different
   * order is correct on Postgres and silently wrong on MySQL — a timestamp
   * landing in a `source_ref` column.
   *
   * Values here appear in the projection, a join, the where, the having and the
   * limit — deliberately out of the order a naive implementation would collect
   * them.
   */
  const { my } = both((q) =>
    q
      .select(as(sum('balance_minor'), 'total'))
      .join('stores', compare(col('stores.id'), '=', 'store-join'), undefined)
      .where('currency', 'USD')
      .groupBy('currency')
      .having(compare(count(), '>', 2))
      .limit(10)
      .toSelect(),
  );

  assert.deepEqual(
    my.parameters,
    ['store-join', 'USD', 2, 10],
    `bind order must follow the text — got ${my.sql}`,
  );

  // And the text really does read in that order.
  const positions = ['JOIN', 'WHERE', 'HAVING', 'LIMIT'].map((word) => my.sql.indexOf(word));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, my.sql);
});

test('a placeholder can never be written by hand, so the counts cannot drift', () => {
  // The binder refuses a mismatch; the builder is the only thing that writes
  // placeholders, so the two lists are the same list by construction.
  const { pg } = both((q) => q.whereIn('id', ['a', 'b', 'c']).toSelect());
  assert.equal(pg.sql, 'SELECT * FROM "gift_cards" WHERE ("id" IN ($1, $2, $3))');
  assert.deepEqual(pg.parameters, ['a', 'b', 'c']);
});

// --- the shapes §4.10.2 asks for -------------------------------------------

test('joins, grouping and aggregates', () => {
  const { pg, my } = both((q) =>
    q
      .select('status', as(count(), 'n'))
      .leftJoin('customers', compare(col('customers.id'), '=', col('customer_id')))
      .groupBy('status')
      .orderBy('status', 'DESC')
      .toSelect(),
  );

  assert.match(pg.sql, /LEFT JOIN "customers" ON "customers"\."id" = "customer_id"/);
  assert.match(pg.sql, /COUNT\(\*\)::int AS "n"/);
  assert.match(my.sql, /COUNT\(\*\) AS `n`/);
  assert.match(my.sql, /GROUP BY `status` ORDER BY `status` DESC/);
});

test('comparing to null becomes IS NULL rather than the answer nobody wants', () => {
  /**
   * `= NULL` is never true in any dialect. It is one of the quietest wrong
   * answers in SQL: a filter that matches nothing and reports it as "no
   * results" rather than as a mistake.
   */
  const { pg } = both((q) => q.where('deleted_at', '=', null).toSelect());
  assert.match(pg.sql, /"deleted_at" IS NULL/);
  assert.deepEqual(pg.parameters, []);
});

test('an empty IN list is FALSE, not everything', () => {
  /**
   * `IN ()` does not parse, and the tempting shortcut — dropping the clause —
   * turns "none of these" into "all rows", which is a filter that returns every
   * row it was meant to exclude.
   */
  const { pg, my } = both((q) => q.whereIn('id', []).toSelect());
  assert.match(pg.sql, /WHERE \(FALSE\)/);
  assert.match(my.sql, /WHERE \(0\)/);
});

test('case-insensitive search is spelled by the dialect', () => {
  const { pg, my } = both((q) => q.whereContains('note', 'refund').toSelect());
  assert.match(pg.sql, /ILIKE/);
  assert.match(my.sql, /LIKE/);
  assert.deepEqual(my.parameters, ['%refund%']);
});

test('now() is the database clock, at the precision each engine needs', () => {
  /**
   * `CURRENT_TIMESTAMP(3)` is a MySQL spelling that appears in module code
   * today. A bare `CURRENT_TIMESTAMP` on MySQL is whole seconds, and every
   * timestamp column here is `(3)` — so the "portable" spelling would silently
   * truncate every `updated_at` the adapter writes.
   */
  const { pg, my } = both((q) => q.where('id', 'x').toUpdate({ updated_at: now() }));
  assert.match(pg.sql, /"updated_at" = CURRENT_TIMESTAMP\b/);
  assert.match(my.sql, /`updated_at` = CURRENT_TIMESTAMP\(3\)/);
});

// --- writes -----------------------------------------------------------------

test('an insert names its columns and binds every value', () => {
  const { pg } = both((q) => q.toInsert([{ id: 'a', balance_minor: 500, created_at: now() }]));
  assert.equal(
    pg.sql,
    'INSERT INTO "gift_cards" ("id", "balance_minor", "created_at") VALUES ($1, $2, CURRENT_TIMESTAMP)',
  );
  assert.deepEqual(pg.parameters, ['a', 500]);
});

test('rows in one insert must set the same columns', () => {
  // Otherwise the second row's values land in the first row's columns —
  // silently, because the counts still match.
  assert.throws(
    () => new TableQuery(recorder(), mysqlDialect, 'gift_cards').toInsert([{ a: 1 }, { b: 2 }]),
    QueryAdapterError,
  );
});

test('an update or delete without a condition is refused', () => {
  /**
   * An UPDATE with no predicate rewrites every row in the table and the cost of
   * forgetting one is not recoverable.
   */
  assert.throws(
    () => new TableQuery(recorder(), mysqlDialect, 'gift_cards').toUpdate({ status: 'used' }),
    /Refusing to update every row/,
  );
  assert.throws(
    () => new TableQuery(recorder(), mysqlDialect, 'gift_cards').toDelete(),
    /Refusing to delete every row/,
  );
});

test('a write reports what it touched rather than assuming', async () => {
  const runner = recorder();
  const affected = await new TableQuery(runner, mysqlDialect, 'gift_cards')
    .where('id', 'a')
    .update({ status: 'used' });

  assert.equal(affected, 1);
  assert.equal(runner.calls.length, 1);
});

// --- the reason this layer exists ------------------------------------------

test('MySQL assignments are ordered so they see the PRE-update row', () => {
  /**
   * B26-002, made unwritable.
   *
   * Written in the natural order — reduce the balance, then derive the status
   * from it — MySQL evaluates left to right and the status sees the ALREADY
   * REDUCED balance, subtracting the amount twice. A £50 card with £10 spent
   * came back `used` with £40 still on it.
   *
   * The adapter emits the reader before the writer, so MySQL produces the
   * answer Postgres would.
   */
  const assignments = {
    balance_minor: sub(col('balance_minor'), 1000),
    status: caseWhen([{ when: compare(col('balance_minor'), '<=', 1000), then: 'used' }], 'active'),
  };

  const my = new TableQuery(recorder(), mysqlDialect, 'gift_cards')
    .where('id', 'a')
    .toUpdate(assignments);

  const statusAt = my.sql.indexOf('`status` =');
  const balanceAt = my.sql.indexOf('`balance_minor` =');

  assert.ok(statusAt > -1 && balanceAt > -1, my.sql);
  assert.ok(
    statusAt < balanceAt,
    `status must be assigned before the balance moves — got ${my.sql}`,
  );

  // And the values still bind in the order the text reads them.
  assert.deepEqual(my.parameters, [1000, 'used', 'active', 1000, 'a'], my.sql);
});

test('Postgres keeps the author’s order, because it does not need ours', () => {
  const pg = new TableQuery(recorder(), postgresDialect, 'gift_cards')
    .where('id', 'a')
    .toUpdate({
      balance_minor: sub(col('balance_minor'), 1000),
      status: caseWhen(
        [{ when: compare(col('balance_minor'), '<=', 1000), then: 'used' }],
        'active',
      ),
    });

  assert.ok(pg.sql.indexOf('"balance_minor" =') < pg.sql.indexOf('"status" ='), pg.sql);
});

test('an assignment that reads a column nothing else writes is left alone', () => {
  // Only a dependency on a column the SAME statement writes forces an order.
  const my = new TableQuery(recorder(), mysqlDialect, 'gift_cards')
    .where('id', 'a')
    .toUpdate({ balance_minor: sub(col('balance_minor'), 100), updated_at: now() });

  assert.ok(my.sql.includes('`balance_minor` ='));
  assert.ok(my.sql.includes('`updated_at` = CURRENT_TIMESTAMP(3)'));
});

test('assignments that depend on each other in a circle are refused, not guessed', () => {
  /**
   * A reads B while writing A, and B reads A while writing B. No order gives
   * both the pre-update value. Picking one silently is exactly how B26-002
   * happened, so the caller is told which two columns disagree.
   */
  assert.throws(
    () =>
      new TableQuery(recorder(), mysqlDialect, 'gift_cards')
        .where('id', 'a')
        .toUpdate({
          balance_minor: sub(col('status_count'), 1),
          status_count: sub(col('balance_minor'), 1),
        }),
    (error) =>
      error instanceof QueryAdapterError &&
      /depend on each other in a circle/.test(error.message) &&
      /balance_minor/.test(error.message) &&
      /status_count/.test(error.message),
  );
});

test('a three-step chain still orders correctly', () => {
  // c reads b, b reads a, a is written. Every reader must precede its writer.
  const my = new TableQuery(recorder(), mysqlDialect, 'gift_cards')
    .where('id', 'x')
    .toUpdate({
      a: 1,
      b: sub(col('a'), 1),
      c: sub(col('b'), 1),
    });

  const at = (column) => my.sql.indexOf(`\`${column}\` =`);
  assert.ok(at('c') < at('b'), my.sql);
  assert.ok(at('b') < at('a'), my.sql);
});

// --- conditions -------------------------------------------------------------

test('or() and nested conditions compile with their values in order', () => {
  const { my } = both((q) =>
    q
      .whereCondition(
        or(compare(col('status'), '=', 'active'), compare(col('status'), '=', 'disabled')),
      )
      .where('store_id', 's1')
      .toSelect(),
  );

  assert.deepEqual(my.parameters, ['active', 'disabled', 's1']);
});

// --- the vocabulary the storefront needs ------------------------------------

test('coalesce, lower and like spell themselves on both engines', () => {
  const { pg, my } = both((q) =>
    q
      .whereCondition(compare(coalesce(col('compare_at_minor'), 0), '<', 10000))
      .whereCondition(like('title', '%rain%'))
      .toSelect(),
  );

  assert.match(pg.sql, /COALESCE\("compare_at_minor", \$\d+\) < \$\d+/);
  assert.match(my.sql, /COALESCE\(`compare_at_minor`, \?\) < \?/);
  assert.match(my.sql, /`title` LIKE \?/);
  // The fallback binds before the comparison value, because it is written first.
  assert.deepEqual(my.parameters, [0, 10000, '%rain%']);
});

test('a user’s own wildcards are escaped, not honoured', () => {
  /**
   * A merchant searching for `50%` means the characters. Without escaping, the
   * `%` is "anything after 50" and the search quietly returns the catalogue.
   */
  assert.equal(escapeLikeTerm('50%'), '50\\%');
  assert.equal(escapeLikeTerm('a_b'), 'a\\_b');
  assert.equal(escapeLikeTerm('back\\slash'), 'back\\\\slash');
});

test('NOT LIKE is its own thing, not a negated string', () => {
  const { my } = both((q) => q.whereCondition(like('title', '%x%', true)).toSelect());
  assert.match(my.sql, /`title` NOT LIKE \?/);
});

test('a subquery binds its values in the outer statement’s order', () => {
  /**
   * The reason `exists` takes a builder rather than SQL text. A subquery
   * written as a string would collect its values separately, and on MySQL —
   * where every placeholder is positional — the outer and inner lists would
   * interleave wrongly. Here there is one binder and one order.
   */
  const { my } = both((q) =>
    q
      .where('store_id', 's1')
      .whereCondition(
        exists(
          new TableQuery(recorder(), mysqlDialect, 'products_tags', 't')
            .select('id')
            .where('t.tag', 'sale'),
        ),
      )
      .where('status', 'active')
      .toSelect(),
  );

  assert.match(my.sql, /EXISTS \(SELECT/);
  assert.deepEqual(my.parameters, ['s1', 'sale', 'active'], my.sql);
});

test('lower() wraps whatever it is given', () => {
  const { pg } = both((q) => q.select(as(lower(col('vendor')), 'v')).toSelect());
  assert.match(pg.sql, /LOWER\("vendor"\) AS "v"/);
});

test('ordering by a projection alias does not qualify it with the table alias', () => {
  /**
   * `orderBy` qualifies a bare name, which is right for a column and wrong for
   * a computed one — a ranking selected `AS rank_order` would be ordered by
   * `p.rank_order`, a column that does not exist.
   */
  const q = new TableQuery(recorder(), mysqlDialect, 'products', 'p');
  const { sql } = q
    .select(as(count(), 'rank_order'))
    .where('id', 'x')
    .orderByAlias('rank_order', 'ASC')
    .orderBy('created_at', 'DESC')
    .toSelect();

  assert.match(sql, /ORDER BY `rank_order` ASC, `p`\.`created_at` DESC/, sql);
});
