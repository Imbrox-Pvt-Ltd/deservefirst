/**
 * UI · tests/list-count.test.mjs
 * A list says how many there are, or that there are more: never its page size.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { listCount } from '../dist/templates/list-count.js';

const page = (rows, more = {}, totalCount) => ({
  nodes: Array.from({ length: rows }),
  pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null, ...more },
  ...(totalCount === undefined ? {} : { totalCount }),
});

test('the total when the server gave one, and otherwise only what is known', () => {
  assert.equal(listCount(page(50, { hasNextPage: true }, 137)), '137');
  assert.equal(listCount(page(50, { hasNextPage: true })), '50+');
  assert.equal(listCount(page(37, { hasPreviousPage: true })), '37+');
  assert.equal(listCount(page(3)), '3');
  assert.equal(listCount(page(0, {}, 0)), '0');
});

test('the list screen says it in the table it draws', () => {
  const screen = readFileSync(new URL('../src/templates/ListScreen.tsx', import.meta.url), 'utf8');
  assert.match(screen, /total=\{listCount\(connection\)\}/);
  const table = readFileSync(new URL('../src/kit/IndexTable.tsx', import.meta.url), 'utf8');
  assert.match(table, /<caption[\s\S]*?\{total \?\? itemCount\}/);
});
