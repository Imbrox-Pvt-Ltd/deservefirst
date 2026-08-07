/**
 * Storefront · tests/json-filter.test.mjs
 * `| json`, which every theme uses and which did not exist.
 *
 * The assertions that matter are about what it does with NOTHING. A theme
 * splices this into a JavaScript object literal, so the empty string is a
 * syntax error that takes the whole script tag with it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { jsonFilters } from '../../../dist/storefront/engine/filters/json.js';

const json = jsonFilters.filters.find((filter) => filter.name === 'json');
const apply = (value) => json.apply({}, value, { positional: [], named: {} });

test('a missing value is null, never nothing', () => {
  // `cartType: ,` is the bug this exists to stop.
  assert.equal(apply(undefined), 'null');
  assert.equal(apply(null), 'null');
});

test('ordinary values round-trip', () => {
  assert.equal(apply('hi'), '"hi"');
  assert.equal(apply(42), '42');
  assert.equal(apply(false), 'false');
  assert.deepEqual(JSON.parse(apply({ a: 1, b: [2, 3] })), { a: 1, b: [2, 3] });
});

test('a closing script tag cannot end the tag it sits in', () => {
  /**
   * The HTML parser runs before the JavaScript one and does not know it is
   * inside a string, so an unescaped `</script>` in a product title would be
   * stored XSS on every page that lists it.
   */
  const encoded = apply('</script><img onerror=alert(1)>');
  assert.ok(!encoded.includes('</script>'), encoded);
  assert.ok(!encoded.includes('\u2028'), 'a raw U+2028 breaks the literal');
  // Still the same string once JavaScript parses it.
  assert.equal(JSON.parse(encoded), '</script><img onerror=alert(1)>');
});

test('javascript line terminators are escaped', () => {
  // Valid JSON, a syntax error as a JavaScript literal.
  const encoded = apply('a\u2028b\u2029c');
  assert.ok(!encoded.includes('\u2029'), 'a raw U+2029 breaks the literal');
  assert.ok(!encoded.includes('\u2028'), 'a raw U+2028 breaks the literal');
  assert.equal(JSON.parse(encoded), 'a\u2028b\u2029c');
});

test('a drop is asked how it presents itself', () => {
  const drop = { toLiquid: () => ({ title: 'Shirt' }) };
  assert.deepEqual(JSON.parse(apply(drop)), { title: 'Shirt' });
});

test('a map and a set do not serialise as empty objects', () => {
  assert.deepEqual(JSON.parse(apply(new Map([['a', 1]]))), { a: 1 });
  assert.deepEqual(JSON.parse(apply(new Set([1, 2]))), [1, 2]);
});

test('a cycle is null rather than a thrown render', () => {
  const cycle = { name: 'a' };
  cycle.self = cycle;
  assert.equal(apply(cycle), 'null');
});

test('the result is always parseable, which is the whole contract', () => {
  for (const value of [undefined, null, '', 0, [], {}, new Map(), () => {}, Symbol('x')]) {
    const encoded = apply(value);
    assert.notEqual(encoded, '', `${String(value)} rendered nothing`);
    assert.doesNotThrow(() => JSON.parse(encoded), `${String(value)} rendered ${encoded}`);
  }
});
