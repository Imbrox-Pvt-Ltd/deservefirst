/**
 * Core · rate-limit/tests/query-cost.test.mjs
 * The number `graphqlCost` charges, and the two ways it can still be a lie.
 *
 * Charging every query 1 is a request counter. Charging field names that
 * appear in strings or argument lists is a cost that does not measure the
 * query. These pin that a deep document costs more than a shallow one, and
 * that noise is not charged.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { queryCost } from '../../../../dist/core/rate-limit/query-cost.js';

test('a deep query costs more than a shallow one', () => {
  const shallow = queryCost('{ shop { name } }');
  const deep = queryCost('{ shop { products { edges { node { id title } } } } }');
  assert.ok(deep > shallow, `deep ${deep} must cost more than shallow ${shallow}`);
});

test('an empty document still costs 1, so a flood of blanks spends the budget', () => {
  assert.equal(queryCost(''), 1);
  assert.equal(queryCost('   '), 1);
});

test('a field name inside a string is not charged', () => {
  const bare = queryCost('{ shop { name } }');
  const withString = queryCost('{ shop(filter: "products { edges { node { id } } }") { name } }');
  assert.equal(withString, bare, 'a string argument must not inflate the cost');
});

test('argument names are not charged as fields', () => {
  const bare = queryCost('{ products { id } }');
  const withArgs = queryCost('{ products(first: 10, after: "abc") { id } }');
  assert.equal(withArgs, bare);
});

test('an alias is not a second field', () => {
  const named = queryCost('{ shop { name } }');
  const aliased = queryCost('{ store: shop { name } }');
  assert.equal(aliased, named);
});

test('an operation name is not a field', () => {
  const anonymous = queryCost('{ shop { name } }');
  const named = queryCost('query GetShop { shop { name } }');
  assert.equal(named, anonymous);
});
