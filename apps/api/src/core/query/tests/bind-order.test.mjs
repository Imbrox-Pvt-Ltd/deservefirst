/**
 * Core · query/tests/bind-order.test.mjs
 * Bound values arrive in the order their placeholders are written.
 *
 * **B37-001 / B36-007.** `compile()` has a side effect: it binds. So the order
 * in which a construct compiles its sub-expressions must be the order they
 * appear in the finished statement, or the binder hands each value to the wrong
 * placeholder. `inList` compiled its VALUES into a local and then compiled its
 * SUBJECT inside the template literal, so the subject was written first and
 * bound second.
 *
 * That was invisible for six batches because every subject was a bare column,
 * which binds nothing and has no order to get wrong. The first subject that
 * carried a value of its own — the storefront's case-insensitive facet,
 * `LOWER(COALESCE(p.product_type, ''))` — swapped the empty string with the
 * shopper's search term and produced
 *
 *     LOWER(COALESCE(product_type, 'shirts')) IN ('')
 *
 * which is valid SQL, raises nothing, and returns no rows. The collection page
 * offered "Shirts" and answered "no products".
 *
 * The tests below are deliberately about the CLASS rather than that one
 * construct. Postgres numbers its placeholders, so a statement whose `$n` do
 * not ascend left to right is one whose binding order and textual order
 * disagree — checkable mechanically, for any expression anybody writes later.
 * §4.10.1, and the reason `boundParametersAreOrdered` exists as a rule.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mysqlDialect,
  postgresDialect,
} from '../../../../dist/core/list-engine/dialect.js';
import { TableQuery } from '../../../../dist/core/query/builder.js';
import {
  add,
  caseWhen,
  coalesce,
  col,
  compare,
  inList,
  lower,
  or,
  sub,
} from '../../../../dist/core/query/expression.js';

/** A builder over one unscoped table, so these tests are about expressions. */
const table = (dialect) => new TableQuery('products', dialect, { scope: 'none' });

/** The `$n` in a Postgres statement, in the order they are written. */
const placeholderOrder = (sql) => [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));

/**
 * The property, stated once.
 *
 * Ascending `$n` means every value was bound at the moment its placeholder was
 * written. Anything else means some sub-expression compiled out of turn.
 */
function assertBindOrder(sql, parameters, what) {
  const order = placeholderOrder(sql);
  const ascending = [...order].sort((a, b) => a - b);
  assert.deepEqual(order, ascending, `${what}: placeholders out of order in ${sql}`);
  assert.equal(
    order.length,
    parameters.length,
    `${what}: ${order.length} placeholders but ${parameters.length} values`,
  );
}

test('the facet predicate binds its subject before its list (B36-007)', () => {
  /**
   * The exact shape the storefront builds, and the regression this file is for.
   * Asserted on the VALUES as well as the order, because ascending placeholders
   * with the wrong values in them would still be a broken filter.
   */
  const query = table(postgresDialect)
    .where('store_id', 'store_sf_demo')
    .whereCondition(inList(lower(coalesce(col('product_type'), '')), ['shirts']));

  const { sql, parameters } = query.toSelect();

  assertBindOrder(sql, parameters, 'inList over coalesce');
  assert.deepEqual(
    parameters,
    ['store_sf_demo', '', 'shirts'],
    'the empty COALESCE default is written before the search term, so it binds first',
  );
  // And the statement itself says what it should.
  assert.match(sql, /LOWER\(COALESCE\("product_type", \$2\)\) IN \(\$3\)/);
});

test('the same predicate on MySQL puts its values in the same order', () => {
  /**
   * MySQL's `?` carries no number, so the ordering bug is invisible in the SQL
   * and shows only in the values — which is why it survived. The assertion has
   * to be on the parameters here.
   */
  const query = table(mysqlDialect)
    .where('store_id', 'store_sf_demo')
    .whereCondition(inList(lower(coalesce(col('product_type'), '')), ['shirts']));

  const { sql, parameters } = query.toSelect();

  assert.deepEqual(parameters, ['store_sf_demo', '', 'shirts']);
  assert.equal((sql.match(/\?/g) ?? []).length, parameters.length);
});

test('every construct that nests a value binds in textual order', () => {
  /**
   * The general sweep. Each case puts a parameter-carrying expression in a
   * position where a careless implementation would compile it out of turn —
   * inside an IN subject, inside a CASE branch, on both sides of a comparison,
   * nested two deep.
   *
   * A construct added later that gets this wrong fails here rather than in a
   * shop's collection page.
   */
  const cases = [
    ['inList subject carries a value', inList(coalesce(col('vendor'), 'none'), ['atelier', 'other'])],
    ['inList over a nested expression', inList(lower(coalesce(col('title'), '')), ['a', 'b', 'c'])],
    ['compare with values on both sides', compare(coalesce(col('a'), 1), '<', add(col('b'), 2))],
    [
      'caseWhen branches then fallback',
      compare(
        caseWhen([{ when: compare(col('status'), '=', 'active'), then: 1 }], 0),
        '=',
        7,
      ),
    ],
    [
      'or of two parameter-carrying conditions',
      or(
        inList(coalesce(col('x'), 'p'), ['q']),
        compare(sub(col('y'), 3), '>', 4),
      ),
    ],
  ];

  for (const [what, condition] of cases) {
    const { sql, parameters } = table(postgresDialect)
      .where('store_id', 's1')
      .whereCondition(condition)
      .toSelect();

    assertBindOrder(sql, parameters, what);
    assert.equal(parameters[0], 's1', `${what}: the earliest value must still bind first`);
  }
});

test('an empty list still refuses to become "everything"', () => {
  /**
   * Kept alongside the ordering tests because the fix moved code around inside
   * this branch's function, and the empty-list guard is the other way `inList`
   * can quietly return every row it was meant to exclude.
   */
  const { sql, parameters } = table(postgresDialect)
    .whereCondition(inList(coalesce(col('vendor'), ''), []))
    .toSelect();

  assert.match(sql, /FALSE/i, sql);
  assert.deepEqual(parameters, [], 'a refused list binds nothing at all');
});
