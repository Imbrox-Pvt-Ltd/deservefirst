/**
 * UI · tests/list-sort.test.mjs
 * The sort cycle a list heading click is allowed to write.
 *
 * `ListScreen` declared `sortable` on its columns and never called `setSort`.
 * The URL already understood `order`, and the products page already forwarded
 * it to the API — Batch 17 proved `?order=title asc` reorders. What was
 * missing was the control. These tests pin the cycle, the URL round trip, and
 * the wiring, so a heading cannot go back to being a label that looks like a
 * column name and nothing else.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EMPTY_LIST_QUERY,
  parseListQuery,
  serializeListQuery,
} from '../../contracts/dist/index.js';

import { ariaSortFor, nextSort, sortDirectionFor } from '../dist/templates/list-sort.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the first click on a column sorts it ascending', () => {
  assert.deepEqual(nextSort(null, 'title'), { field: 'title', direction: 'asc' });
  assert.equal(sortDirectionFor('title', null), null);
  assert.equal(ariaSortFor('title', null), 'none');
});

test('a second click on the same column reverses the direction', () => {
  const first = nextSort(null, 'title');
  const second = nextSort(first, 'title');
  assert.deepEqual(second, { field: 'title', direction: 'desc' });
  assert.equal(sortDirectionFor('title', second), 'desc');
  assert.equal(ariaSortFor('title', second), 'descending');
  assert.equal(ariaSortFor('vendor', second), 'none');

  const third = nextSort(second, 'title');
  assert.deepEqual(third, { field: 'title', direction: 'asc' });
  assert.equal(ariaSortFor('title', third), 'ascending');
});

test('a click on a different column starts that column at ascending', () => {
  /**
   * Inheriting `desc` from the previous column would make "sort by price"
   * mean "high to low" with nothing on screen to explain why.
   */
  const byTitleDesc = { field: 'title', direction: 'desc' };
  assert.deepEqual(nextSort(byTitleDesc, 'price'), { field: 'price', direction: 'asc' });
});

test('the sort a heading writes survives the URL the list already reads', () => {
  const written = serializeListQuery({
    ...EMPTY_LIST_QUERY,
    sort: nextSort(null, 'title'),
  });
  assert.equal(written.get('order'), 'title asc');

  const reversed = serializeListQuery({
    ...EMPTY_LIST_QUERY,
    sort: nextSort(nextSort(null, 'title'), 'title'),
  });
  assert.equal(reversed.get('order'), 'title desc');

  const read = parseListQuery(reversed);
  assert.deepEqual(read.sort, { field: 'title', direction: 'desc' });
});

test('ListScreen calls setSort from a sortable heading, and IndexTable draws the control', () => {
  const screen = readFileSync(join(ROOT, 'src/templates/ListScreen.tsx'), 'utf8');
  const table = readFileSync(join(ROOT, 'src/kit/IndexTable.tsx'), 'utf8');

  assert.match(
    screen,
    /state\.setSort\(nextSort\(state\.query\.sort, column\.id\)\)/,
    'ListScreen still never writes the sort the URL already understands',
  );
  assert.match(
    screen,
    /sortable: column\.sortable === true/,
    'ListScreen still drops the sortable flag the column declared',
  );
  assert.match(table, /aria-sort=\{ariaSort\}/, 'IndexTable headings still carry no sort state');
  assert.match(
    table,
    /heading\.sortable && heading\.onSort/,
    'IndexTable still draws a sort heading without requiring a handler',
  );
  assert.doesNotMatch(
    screen,
    /headings=\{\s*visibleColumns\.map\(\(column\) => \(\{ title: column\.title \}\)\)/,
    'ListScreen still maps headings to a title and nothing else',
  );
});
