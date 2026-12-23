/**
 * UI · tests/list-empty.test.mjs
 * Which empty-list sentence a merchant is allowed to see (**§3.3.1**).
 *
 * `ListScreen` used the search-empty copy for every empty list. The products
 * list never passed its own `emptyState`, so a store with no products was
 * told "No products found / Try changing the filters or search term". These
 * tests pin the distinction, the saved-view case, and the wiring.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { listIsNarrowed } from '../dist/templates/list-empty.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const VIEWS = [
  { id: 'all', query: '' },
  { id: 'active', query: 'status:active' },
  { id: 'draft', query: 'status:draft' },
];

const OPEN = { filters: [], text: '', savedViewId: null };

test('an untouched list is not narrowed', () => {
  assert.equal(listIsNarrowed(OPEN, VIEWS), false);
  assert.equal(listIsNarrowed({ ...OPEN, savedViewId: 'all' }, VIEWS), false);
  assert.equal(listIsNarrowed({ ...OPEN, text: '   ' }, VIEWS), false);
});

test('a filter or a search word narrows the list', () => {
  assert.equal(
    listIsNarrowed({ ...OPEN, filters: [{ field: 'status', operator: ':', value: 'draft' }] }, VIEWS),
    true,
  );
  assert.equal(listIsNarrowed({ ...OPEN, text: 'shirt' }, VIEWS), true);
});

test('a saved view with a query is narrowed even before the URL copies it', () => {
  /**
   * The products page applies `status:active` for `savedViewId=active` when
   * the URL carries no `query`. An empty Active tab is not an empty catalogue,
   * and the default empty state has to know that without waiting for chips.
   */
  assert.equal(listIsNarrowed({ ...OPEN, savedViewId: 'active' }, VIEWS), true);
  assert.equal(listIsNarrowed({ ...OPEN, savedViewId: 'draft' }, VIEWS), true);
});

test('an unknown saved view id does not invent a narrowing', () => {
  assert.equal(listIsNarrowed({ ...OPEN, savedViewId: 'missing' }, VIEWS), false);
});

test('ListScreen uses the none-yet sentence unless the list is narrowed', () => {
  const screen = readFileSync(join(ROOT, 'src/templates/ListScreen.tsx'), 'utf8');

  assert.match(
    screen,
    /listIsNarrowed\(state\.query, views\)/,
    'ListScreen still never asks whether the empty list was narrowed',
  );
  assert.match(
    screen,
    /t\('list\.empty', \{ plural: resourceName\.plural \}\)/,
    'ListScreen still has no none-yet sentence for an unfiltered empty list',
  );
  assert.match(
    screen,
    /emptyState=\{emptyState \?\? defaultEmptyState\}/,
    'ListScreen still ignores the none-yet / none-match split on its default empty state',
  );
  assert.doesNotMatch(
    screen,
    /emptyState=\{\s*emptyState \?\? \(\s*<EmptySearchResult\s*title=\{t\('list\.empty\.search\.title'/,
    'ListScreen still uses the search-empty sentence for every empty list',
  );
});
