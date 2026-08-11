/**
 * Core · tests/csv.test.mjs
 * The CSV reader, tested now that something reads CSVs.
 *
 * **B43-005.** These helpers sat in core with no callers and no tests since the
 * toolkit was written — the B31-004 / B40-005 shape. Batch 44's catalog import
 * is the caller, so this is the coverage that should have travelled with them.
 *
 * The export half and the bulk-operation types are gone rather than tested:
 * nothing serves a CSV out and there is no background bulk runner, and testing
 * code nobody calls is how a dead capability acquires the look of a live one.
 *
 * Everything here is about a real spreadsheet rather than a tidy one. A
 * merchant's export has quoted commas in descriptions, doubled quotes where
 * they wrote inches, CRLF line endings from Excel, and a trailing blank line.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCsv, parseCsvLine } from '../../../dist/core/entity-toolkit/index.js';

test('a quoted comma stays inside its field', () => {
  /**
   * The classic import bug, and the reason this is not `line.split(',')`.
   * Without it, "Blue, large" becomes two columns and every column after it
   * shifts by one — so the price lands in the vendor field and nothing errors.
   */
  assert.deepEqual(parseCsvLine('Shirt,"Blue, large",19.00'), ['Shirt', 'Blue, large', '19.00']);
});

test('a doubled quote is one quote', () => {
  /** `"12"" wide"` — what a merchant writing inches produces. */
  assert.deepEqual(parseCsvLine('Shelf,"12"" wide",40.00'), ['Shelf', '12" wide', '40.00']);
});

test('an empty field is empty, not missing', () => {
  /**
   * Position matters more than presence: `a,,c` is three columns with a blank
   * middle, and collapsing it to two would silently shift every later value.
   */
  assert.deepEqual(parseCsvLine('a,,c'), ['a', '', 'c']);
  assert.deepEqual(parseCsvLine('a,b,'), ['a', 'b', '']);
});

test('rows are keyed by header, and a short row is blank rather than undefined', () => {
  const { headers, rows } = parseCsv('Title,Price,Vendor\nShirt,19.00');

  assert.deepEqual(headers, ['Title', 'Price', 'Vendor']);
  assert.equal(rows[0]?.Title, 'Shirt');
  assert.equal(rows[0]?.Vendor, '', 'a missing trailing column reads as blank');
});

test('CRLF line endings are read', () => {
  /** What Excel writes on Windows, which is most files a merchant sends. */
  const { rows } = parseCsv('Title,Price\r\nShirt,19.00\r\nMug,9.00\r\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.Title, 'Mug');
});

test('a newline inside a quoted field does not end the row', () => {
  /**
   * A description written across two lines. Splitting the file on `\n` first
   * would turn one product into two rows, the second of them nonsense.
   */
  const { rows } = parseCsv('Title,Description\n"Shirt","Soft.\nBreathable."');

  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.Description, 'Soft.\nBreathable.');
});

test('blank lines are skipped, including the trailing one', () => {
  const { rows } = parseCsv('Title,Price\nShirt,19.00\n\n');
  assert.equal(rows.length, 1);
});

test('a file with only a header has no rows, and does not throw', () => {
  const { headers, rows } = parseCsv('Title,Price\n');
  assert.deepEqual(headers, ['Title', 'Price']);
  assert.deepEqual(rows, []);
});

test('an empty file answers empty rather than failing', () => {
  assert.deepEqual(parseCsv(''), { headers: [], rows: [] });
});
