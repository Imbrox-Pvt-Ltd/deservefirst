/**
 * Catalog · tests/product-import.test.mjs
 * Importing a catalogue: what lands, what is refused, and what is said out loud.
 *
 * **B17-009 / B43-005.** §3.15 asks for a real migration path, and the bar it
 * sets is per-row: a file of two hundred products with three bad rows must
 * import a hundred and ninety-seven and name the three. So most of this file is
 * about refusal — an import that only proves the happy path is an import whose
 * failure mode is a merchant discovering months later that eleven products
 * never arrived.
 *
 * Two tests are here because the live path got them wrong and the response did
 * not say so:
 *
 *   - **`Body (HTML)` matched nothing**, so every description was dropped while
 *     every row still reported "created". Found by reading the table.
 *   - **Refused rows came back nameless**, because the report read `row.title`
 *     and the file's header was `Title`.
 *
 * Both are the same defect in different clothes: the import claiming to have
 * done something it had not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ignoredColumns,
  mapProductRow,
  parsePriceAmount,
  recognisedColumns,
  titleForReport,
} from '../../../../dist/modules/catalog/domain/index.js';
import { ProductImportService } from '../../../../dist/modules/catalog/application/index.js';

// --- the mapping ------------------------------------------------------------

test('a row missing a title is refused, and the column named is the one they wrote', () => {
  const outcome = mapProductRow({ Title: '', 'Variant Price': '19.00' }, 4);

  assert.equal(outcome.ok, false);
  assert.equal(outcome.errors[0].line, 4);
  assert.equal(outcome.errors[0].column, 'Title', 'their header, not our internal name');
  assert.match(outcome.errors[0].message, /needs a title/);
});

test('every problem with a row is reported at once', () => {
  /**
   * Not first-error-wins. A merchant fixing a spreadsheet wants the whole list
   * in one pass; returning early means three uploads to learn three things.
   */
  const outcome = mapProductRow({ title: '', price: 'abc', 'old url': 'https://x.example/a' }, 2);

  assert.equal(outcome.ok, false);
  assert.deepEqual(
    outcome.errors.map((error) => error.column).sort(),
    ['old url', 'price', 'title'],
  );
});

test('a header with punctuation still matches — Body (HTML) is a real export column', () => {
  /**
   * **The defect this file exists for.** The first version stripped only
   * spaces, hyphens and underscores, so `Body (HTML)` normalised to
   * `body(html)`, matched no alias, and the description was silently dropped —
   * with the row still reported as created, because it was. `Body (HTML)` is
   * what the commonest product export in this industry writes, so the failure
   * would have been the default experience.
   */
  const outcome = mapProductRow(
    { Title: 'Shirt', 'Body (HTML)': '<p>Soft.</p>', 'Variant Price': '19.00' },
    2,
  );

  assert.equal(outcome.ok, true);
  assert.equal(outcome.row.description, '<p>Soft.</p>');
});

test('the report can name a refused row whatever the file calls its title column', () => {
  /**
   * The other live defect: the report read `row.title`, and a file with a
   * `Title` header has no `title` key — so every refused row came back
   * nameless. "Line 5" is a much worse thing to hand somebody than
   * "Brass Bookmark".
   */
  assert.equal(titleForReport({ Title: 'Brass Bookmark', 'Variant Price': '' }), 'Brass Bookmark');
  assert.equal(titleForReport({ 'Product Name': 'Enamel Mug' }), 'Enamel Mug');
  assert.equal(titleForReport({ Title: '   ' }), null);
});

test('an imported product is a draft unless the file says otherwise', () => {
  /**
   * An import that publishes by default puts products nobody has looked at
   * onto a live storefront, at prices a mapping mistake may have moved by a
   * factor of a hundred.
   */
  const draft = mapProductRow({ title: 'Shirt', price: '19.00' }, 2);
  const active = mapProductRow({ title: 'Shirt', price: '19.00', status: 'active' }, 2);

  assert.equal(draft.row.status, 'draft');
  assert.equal(active.row.status, 'active');
});

// --- prices -----------------------------------------------------------------

test('a currency symbol and thousands separators are accepted', () => {
  /** `$1,299.00` is what a currency-formatted spreadsheet column exports. */
  assert.deepEqual(parsePriceAmount('$1,299.00'), { amount: '1299.00' });
  assert.deepEqual(parsePriceAmount('19.00 USD'), { amount: '19.00' });
  assert.deepEqual(parsePriceAmount('12'), { amount: '12' });
});

test('an ambiguous comma is refused rather than guessed at', () => {
  /**
   * `12,50` is twelve-fifty in half the world and twelve thousand five hundred
   * in the other half, and there is nothing in a CSV to say which. Guessing
   * turns a €12.50 candle into €1,250 on a live storefront, or the reverse, and
   * the merchant finds out from an order. A refused row costs one edit.
   */
  const refused = parsePriceAmount('12,50');
  assert.ok('error' in refused);
  assert.match(refused.error, /twelve-fifty/);
});

test('a negative price is refused, and a blank one says it is missing', () => {
  assert.match(parsePriceAmount('-9.00').error, /negative/);
  assert.match(parsePriceAmount('').error, /missing/);
  assert.match(parsePriceAmount('nine pounds').error, /not a number/);
});

// --- the file ---------------------------------------------------------------

test('a file with no title or price column is recognised as the wrong file', () => {
  /**
   * The most common failed import is not a bad row — it is the wrong file, or
   * one whose delimiter is a semicolon. Every row then reads "title is
   * missing", and two hundred identical errors never say the real thing.
   */
  assert.equal(recognisedColumns(['Title', 'Variant Price']), true);
  assert.equal(recognisedColumns(['Name']), true);
  assert.equal(recognisedColumns(['Email', 'Signed up at']), false);
});

test('columns this import does not read are listed rather than dropped quietly', () => {
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'Image Src', 'Tags']), ['Image Src', 'Tags']);
  assert.deepEqual(ignoredColumns(['Title', 'Body (HTML)', 'Variant Price']), []);
});

// --- the service ------------------------------------------------------------

/** A product service that records what it was asked to create. */
function products(fail = new Set(), existing = new Map()) {
  const created = [];
  return {
    created,
    byHandle: async (handle) => existing.get(handle) ?? null,
    create: async (input) => {
      if (fail.has(input.title)) throw new Error(`"${input.title}" is not allowed`);
      created.push(input);
      return {
        id: `prd_${created.length}`,
        handle: input.title.toLowerCase().replace(/\s+/g, '-'),
        title: input.title,
      };
    },
  };
}

const FILE = [
  'Title,Body (HTML),Variant Price,Status,Old URL',
  'Cedar Desk Tidy,Turned from offcuts.,34.00,active,/products/desk-tidy',
  ',Missing its title.,19.00,,',
  'Brass Bookmark,Thin brass.,,,',
].join('\n');

test('good rows import, bad rows are refused, and the file is not lost to either', async () => {
  /** The whole argument of §3.15's per-row bar, in one assertion. */
  const service = new ProductImportService(products(), async () => 'USD');

  const report = await service.importCsv(FILE);

  assert.equal(report.created, 1);
  assert.equal(report.refused, 2);
  assert.deepEqual(
    report.rows.map((row) => [row.line, row.status]),
    [
      [2, 'created'],
      [3, 'refused'],
      [4, 'refused'],
    ],
  );
});

test('line numbers are the ones the merchant’s spreadsheet shows', async () => {
  /**
   * The header is line 1, so the first product is line 2. Reporting a 0-based
   * row index would send somebody to the wrong row of their own file.
   */
  const report = await new ProductImportService(products(), async () => 'USD').importCsv(FILE);
  assert.equal(report.rows[0].line, 2);
});

test('the price becomes money through the platform’s own parser', async () => {
  const service = products();
  await new ProductImportService(service, async () => 'USD').importCsv(FILE);

  /**
   * 34.00 → 3400 minor units, as a BigInt — money is never a JS number on this
   * platform. Not `× 100` in the import either: `moneyFromDecimalString` knows
   * that JPY has no minor unit, and a second implementation here would be wrong
   * for two currencies out of the box.
   */
  assert.equal(service.created[0].price.amountMinor, 3400n);
  assert.equal(service.created[0].price.currency, 'USD');
});

test('a product the domain refuses is one refused row, not a failed file', async () => {
  /**
   * A title the domain will not accept is still a fact about ONE row. Throwing
   * would lose the other hundred and ninety-nine products, which is the
   * all-or-nothing failure this path exists to avoid.
   */
  const service = new ProductImportService(products(new Set(['Cedar Desk Tidy'])), async () => 'USD');

  const report = await service.importCsv(FILE);

  assert.equal(report.created, 0);
  assert.equal(report.refused, 3);
  assert.match(report.rows[0].errors[0].message, /is not allowed/);
});

test('an old address becomes a redirect to where the product landed', async () => {
  /**
   * **The half of a migration that is not a data copy.** A catalogue that
   * imports perfectly and 404s every link in every email, ad and search result
   * has moved the data and lost the traffic.
   */
  const written = [];
  const service = new ProductImportService(products(), async () => 'USD', {
    create: async (input) => {
      written.push(input);
    },
  });

  const report = await service.importCsv(FILE);

  assert.equal(report.redirects, 1);
  assert.deepEqual(written, [{ from: '/products/desk-tidy', to: '/products/cedar-desk-tidy' }]);
});

test('a redirect that cannot be written does not fail the product', async () => {
  /**
   * The commonest cause is that the merchant imported this file once already,
   * so the source is spoken for — and the existing rule is the one they want.
   * The product is imported and correct either way; the rule is a second,
   * weaker promise, and refusing the first because the second is taken would be
   * the tail wagging the dog.
   */
  const service = new ProductImportService(products(), async () => 'USD', {
    create: async () => {
      throw new Error('"/products/desk-tidy" already redirects somewhere.');
    },
  });

  const report = await service.importCsv(FILE);

  assert.equal(report.created, 1);
  assert.equal(report.redirects, 0);
  assert.equal(report.rows[0].redirectFrom, null);
});

test('a file this import cannot read is refused as a FILE, with one reason', async () => {
  const service = new ProductImportService(products(), async () => 'USD');

  await assert.rejects(
    () => service.importCsv('Email,Signed up at\nsomebody@example.com,2026-01-01'),
    (error) => error.status === 422 && /looks like a title or a price/.test(error.message),
  );
});

test('a file longer than one request can take says so, with the number', async () => {
  /**
   * A real bound, not a guess dressed as one: this import runs inside the
   * request, and `JobRunner` schedules by cron — it can say "every night at
   * two" and cannot say "this file, once". Refusing with a number and a way
   * forward is honest; accepting ten thousand rows and timing out at three
   * thousand is not.
   */
  const rows = Array.from({ length: 501 }, (_, index) => `Product ${index},,19.00,,`);
  const service = new ProductImportService(products(), async () => 'USD');

  await assert.rejects(
    () => service.importCsv(['Title,Body (HTML),Variant Price,Status,Old URL', ...rows].join('\n')),
    (error) => error.status === 422 && /501 rows/.test(error.message),
  );
});

test('a row that would duplicate a product already here is refused', async () => {
  /**
   * **Found by re-running the same file**, which is the workflow this whole
   * path is for: import, read the report, fix three rows, import again.
   * `create` disambiguates a taken handle — right for a merchant typing a
   * second "Linen Shirt" — so the second import produced `cedar-desk-tidy-2`
   * and a full duplicate catalogue, silently, every row reported as created.
   *
   * Refused rather than updated: nothing in a CSV says "I mean to replace what
   * is there", and an import that overwrites can undo an afternoon of admin
   * edits because a stale spreadsheet was uploaded twice.
   */
  const already = new Map([
    ['cedar-desk-tidy', { id: 'prd_old', handle: 'cedar-desk-tidy', title: 'Cedar Desk Tidy' }],
  ]);
  const service = new ProductImportService(products(new Set(), already), async () => 'USD');

  const report = await service.importCsv(FILE);

  assert.equal(report.created, 0);
  assert.equal(report.rows[0].status, 'refused');
  assert.match(report.rows[0].errors[0].message, /already there/);
});

test('the collision is judged on the address, not on the exact title', async () => {
  /**
   * `Cedar Desk Tidy` and `cedar desk tidy` are one address. Comparing titles
   * would let a re-export with different capitalisation through, which is what
   * a spreadsheet round-trip produces.
   */
  const already = new Map([
    ['cedar-desk-tidy', { id: 'prd_old', handle: 'cedar-desk-tidy', title: 'Whatever it is called now' }],
  ]);
  const service = new ProductImportService(products(new Set(), already), async () => 'USD');

  const report = await service.importCsv(
    'Title,Variant Price\ncedar   desk   tidy,19.00',
  );

  assert.equal(report.refused, 1);
});
