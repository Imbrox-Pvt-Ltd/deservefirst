/**
 * contracts · tests/text-limits.test.mjs
 * The one table of how long a text may be, and what it lets through.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ACTION_TEXT_MAX_BYTES, ADDRESS_MAX, CUSTOM_FIELD_LIMITS, EMAIL_MAX, ORDINARY_TEXT_MAX, RICH_TEXT_MAX_BYTES, RICH_TEXT_REQUEST_BYTES,
  addressFits, bytesIn, tooLongIn, tooLongReason,
} from '../dist/index.js';

test('a field nobody has named gets the ordinary limit, wherever it is', () => {
  assert.equal(tooLongIn({ title: 'x'.repeat(ORDINARY_TEXT_MAX) }), null);
  const long = 'x'.repeat(ORDINARY_TEXT_MAX + 1);
  assert.equal(tooLongIn({ title: long }).field, 'title');
  assert.equal(tooLongIn({ items: [{ title: 'a' }, { title: long }] }).field, 'items.1.title');
  assert.equal(tooLongIn({ [long]: 1 }).unit, 'characters');
  assert.equal(tooLongIn({ email: 'x'.repeat(EMAIL_MAX + 1) }).max, EMAIL_MAX);
});

test('a document is measured in the bytes it takes, so the limit is what really fits', () => {
  const japanese = '漢'.repeat(Math.floor(RICH_TEXT_MAX_BYTES / 3));
  assert.equal(tooLongIn({ body: japanese }), null);
  assert.deepEqual(tooLongIn({ body: `${japanese}漢` }), {
    field: 'body', max: RICH_TEXT_MAX_BYTES, unit: 'bytes', size: bytesIn(japanese) + 3,
  });
  assert.equal(tooLongIn({ values: { title: 'a', body: 'x'.repeat(RICH_TEXT_MAX_BYTES) } }), null);
});

test('a store’s own field may hold a long text, wherever it is saved from', () => {
  assert.equal(tooLongIn({ fields: { 'custom.story': 'x'.repeat(CUSTOM_FIELD_LIMITS.value) } }), null);
  assert.equal(tooLongIn({ fields: { 'custom.story': '漢'.repeat(CUSTOM_FIELD_LIMITS.value) } }), null);
});

test('what is allowed also fits in the request that carries it, at its worst', () => {
  const worst = JSON.stringify({ save: 'post', args: [{ body: '"'.repeat(RICH_TEXT_MAX_BYTES), excerpt: '"'.repeat(128 * 1024) }] });
  assert.ok(bytesIn(worst) <= RICH_TEXT_REQUEST_BYTES);
  // Twice encoded inside an action, whose limit is the framework's one megabyte.
  assert.ok(bytesIn(JSON.stringify({ value: '"'.repeat(ACTION_TEXT_MAX_BYTES) })) < 1024 * 1024);
});

test('a limit is not lent to a field by a name every object has', () => {
  assert.equal(tooLongIn({ constructor: 'x'.repeat(ORDINARY_TEXT_MAX + 1) }).max, ORDINARY_TEXT_MAX);
});

test('a body nested half a million deep is refused, not followed', () => {
  assert.equal(tooLongIn(JSON.parse(`${'['.repeat(500_000)}${']'.repeat(500_000)}`)), 'too-deep');
  assert.equal(tooLongIn({ rules: [{ any: [{ all: [{ value: 'x' }] }] }] }), null);
});

test('an address is refused by its path, or by one value of its query', () => {
  assert.equal(addressFits('/blogs/news', new URLSearchParams({ q: 'x'.repeat(ADDRESS_MAX) })), true);
  assert.equal(addressFits('/blogs/news', new URLSearchParams({ q: 'x'.repeat(ADDRESS_MAX + 1) })), false);
  assert.equal(addressFits(`/${'x'.repeat(ADDRESS_MAX)}`, new URLSearchParams()), false);
});

test('the sentence never says nothing is over, and has no fractions', () => {
  const found = { field: 'body', max: RICH_TEXT_MAX_BYTES, unit: 'bytes', size: RICH_TEXT_MAX_BYTES + 1 };
  assert.deepEqual(tooLongReason(found), { reason: 'error.textTooLong', params: { over: 1, max: 1024 } });
});
