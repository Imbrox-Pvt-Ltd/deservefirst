/**
 * UI · tests/column-visibility.test.mjs
 * The `selectedColumns` token, including the state that used to be impossible
 * (**B82-035**).
 *
 * Empty still means every column — that is the default view, and a default
 * view keeps a clean URL. The bug was the other empty: hiding the last visible
 * column wrote `[]`, the serializer omitted the param, and the next read
 * restored every column. These tests pin the none-token that makes that state
 * survive a round trip, and they pin the default so the fix cannot "solve"
 * none by making every list start blank.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EMPTY_LIST_QUERY,
  parseListQuery,
  serializeListQuery,
} from '../../contracts/dist/index.js';

import {
  NO_LIST_COLUMNS,
  columnIsVisible,
  columnSelectionToken,
  toggleColumn,
  visibleColumns,
} from '../dist/templates/column-visibility.js';

const COLUMNS = [
  { id: 'title', title: 'Title' },
  { id: 'status', title: 'Status' },
  { id: 'vendor', title: 'Vendor' },
];
const IDS = COLUMNS.map((column) => column.id);

test('an omitted token still means every column, and a default URL stays clean', () => {
  assert.deepEqual(
    visibleColumns(COLUMNS, []).map((column) => column.id),
    IDS,
  );
  assert.equal(columnIsVisible('title', []), true);
  assert.equal(serializeListQuery(EMPTY_LIST_QUERY).toString(), '');
  assert.deepEqual(parseListQuery(new URLSearchParams()).columns, []);
});

test('hiding the last visible column does not restore every column', () => {
  /**
   * The defect, as a sequence a person would actually perform. Start from the
   * default (all showing), hide every column but one, then hide that one.
   * The old picker emitted `[]` at the last step, which this module — and
   * `ListScreen` — read as "show everything".
   */
  let selected = [];
  selected = toggleColumn('title', selected, IDS);
  selected = toggleColumn('status', selected, IDS);
  assert.deepEqual(selected, ['vendor']);
  assert.deepEqual(
    visibleColumns(COLUMNS, selected).map((column) => column.id),
    ['vendor'],
  );

  selected = toggleColumn('vendor', selected, IDS);
  assert.deepEqual(selected, [NO_LIST_COLUMNS]);
  assert.deepEqual(visibleColumns(COLUMNS, selected), []);
  assert.equal(columnIsVisible('vendor', selected), false);
  assert.equal(columnIsVisible('title', selected), false);
});

test('none survives the URL, which is the half an empty list cannot do', () => {
  const written = serializeListQuery({ ...EMPTY_LIST_QUERY, columns: [NO_LIST_COLUMNS] });
  assert.equal(written.get('selectedColumns'), NO_LIST_COLUMNS);

  const read = parseListQuery(written);
  assert.deepEqual(read.columns, [NO_LIST_COLUMNS]);
  assert.deepEqual(visibleColumns(COLUMNS, read.columns), []);

  // And the empty list still does not survive, which is why none cannot BE
  // the empty list: serialize drops it, parse returns [], and [] means all.
  const emptied = serializeListQuery({ ...EMPTY_LIST_QUERY, columns: [] });
  assert.equal(emptied.get('selectedColumns'), null);
  assert.deepEqual(parseListQuery(emptied).columns, []);
  assert.equal(visibleColumns(COLUMNS, parseListQuery(emptied).columns).length, COLUMNS.length);
});

test('showing a column from none, and showing every column, both write an honest token', () => {
  const one = toggleColumn('status', [NO_LIST_COLUMNS], IDS);
  assert.deepEqual(one, ['status']);
  assert.deepEqual(
    visibleColumns(COLUMNS, one).map((column) => column.id),
    ['status'],
  );

  const all = toggleColumn('title', toggleColumn('vendor', one, IDS), IDS);
  assert.deepEqual(all, []);
  assert.equal(visibleColumns(COLUMNS, all).length, COLUMNS.length);
});

test('a whitelist keeps declaration order, not click order', () => {
  const selected = toggleColumn('title', ['vendor', 'status'], IDS);
  // title was hidden; turning it on yields every id, which collapses to default.
  assert.deepEqual(selected, []);

  assert.deepEqual(columnSelectionToken(['vendor', 'title'], IDS), ['title', 'vendor']);
});

test('the none-token is not a declared column id', () => {
  /**
   * If a resource ever declared a field called `-`, that column could not be
   * told apart from "none". Scan the admin's own list declarations rather
   * than trusting the claim in the module comment.
   */
  const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
  const declared = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.tsx') || entry.name.endsWith('.ts')) {
        const source = readFileSync(path, 'utf8');
        for (const match of source.matchAll(/\bfield:\s*'([^']+)'/g)) declared.push(match[1]);
      }
    }
  };
  walk(join(root, 'apps/web'));
  assert.ok(declared.length > 20, `expected the admin's declared column fields, found ${declared.length}`);
  assert.equal(
    declared.includes(NO_LIST_COLUMNS),
    false,
    `a declared column id is the none-token: ${declared.filter((id) => id === NO_LIST_COLUMNS)}`,
  );

  const picker = readFileSync(join(root, 'packages/ui/src/templates/ListScreen.tsx'), 'utf8');
  const choice = readFileSync(join(root, 'packages/ui/src/kit/ColumnPicker.tsx'), 'utf8');
  assert.match(choice, /toggleColumn\(/);
  assert.match(choice, /columnIsVisible\(/, 'ColumnPicker still decides visibility without the none-token helper');
  assert.match(
    picker,
    /columnsForToken\(columns, state\.query\.columns\)/,
    'ListScreen still decides which columns to draw without the token helper',
  );
  assert.doesNotMatch(
    choice,
    /selected\.length === 0 \|\| selected\.includes/,
    'ColumnPicker still treats an empty selection as the only "all visible" rule and has no none-token',
  );
  assert.doesNotMatch(
    picker,
    /state\.query\.columns\.length > 0/,
    'ListScreen still treats any non-empty selectedColumns as a whitelist, which cannot tell none from a named column',
  );
});
