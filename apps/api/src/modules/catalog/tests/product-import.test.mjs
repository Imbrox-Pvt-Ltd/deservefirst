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
  addressOf,
  ignoredColumns,
  mapProductRow,
  optionPairsOf,
  metafieldColumns,
  metafieldTypeOf,
  metafieldValueOf,
  optionsOf,
  parseInventory,
  parsePriceAmount,
  recognisedColumns,
  titleForReport,
} from '../../../../dist/modules/catalog/domain/index.js';
import {
  ProductImportService,
  ProductService,
} from '../../../../dist/modules/catalog/application/index.js';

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

test('a price of 900,000 characters is refused at once', () => {
  const started = performance.now();
  assert.match(parsePriceAmount('x'.repeat(450_000) + '1' + 'x'.repeat(450_000)).error, /too long/);
  assert.match(parsePriceAmount('1'.repeat(65)).error, /too long/);
  assert.deepEqual(parsePriceAmount('$1299.00'), { amount: '1299.00' });
  assert.ok(performance.now() - started < 500);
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
  /**
   * The example keeps moving as the import grows: `Tags` left this list in
   * Batch 46, `Image Src` in Batch 48, and metafield columns in Batch 49 —
   * they are reported by name in `metafieldsWithoutDefinition` instead. What
   * is still genuinely unread is a column like `SEO Title`, which a real
   * export carries and this import has never claimed.
   */
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'SEO Title', 'Tags']), ['SEO Title']);
  assert.deepEqual(ignoredColumns(['Title', 'Body (HTML)', 'Variant Price']), []);
});

// --- the service ------------------------------------------------------------

/** A product service that records what it was asked to create. */
function products(fail = new Set(), existing = new Map()) {
  const created = [];
  return {
    created,
    /**
     * Live rows only — like the real repository, and that is the point.
     *
     * The first version of this double answered `byHandle` with deleted
     * products too, so swapping the service back to `byHandle` still passed
     * every test: the double could not tell the two questions apart, and
     * neither could the suite. Found by falsifying the fix against `dist`.
     */
    byHandle: async (handle) => {
      const owner = existing.get(handle);
      return owner && !owner.deleted ? owner : null;
    },
    /** **B44-005**: who OWNS the address, deleted products included. */
    handleOwner: async (handle) => {
      const owner = existing.get(handle);
      return owner ? { id: owner.id, title: owner.title, deleted: owner.deleted ?? false } : null;
    },
    setTags: async () => {},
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
   * The bound is measured, not asserted (**B44-002**): 500 rows take 0.56s,
   * 2,000 take 3.1s and 5,000 take 4.8s on the demo store with tags written
   * per row, so the cap sits at 5,000 rather than at the 500 the first version
   * guessed. Above it the file is refused with the number and a way forward,
   * because unbounded input is a different problem from a slow one.
   */
  const rows = Array.from({ length: 5001 }, (_, index) => `Product ${index},,19.00,,`);
  const service = new ProductImportService(products(), async () => 'USD');

  await assert.rejects(
    () => service.importCsv(['Title,Body (HTML),Variant Price,Status,Old URL', ...rows].join('\n')),
    (error) => error.status === 422 && /5001 rows/.test(error.message),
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

// --- depth: tags and collections (B44-001) ----------------------------------

test('tags come across, and a quoted list is one cell rather than three columns', () => {
  /**
   * `"Sale, Linen, Home"` is one field holding three values. This is where the
   * CSV quoting earns its keep: a naive split on the file's commas would have
   * made it three columns and shifted every later value by two.
   */
  const outcome = mapProductRow(
    { Title: 'Cushion', Price: '45.00', Tags: 'Sale, Linen, Home' },
    2,
  );

  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.row.tags, ['Sale', 'Linen', 'Home']);
});

test('an empty entry in a list is dropped rather than stored as a blank tag', () => {
  /**
   * `Sale, ,Linen` is two tags and a typo. A blank tag renders as a chip in the
   * storefront's filter that nobody can click or remove.
   */
  const outcome = mapProductRow({ Title: 'x', Price: '1', Tags: 'Sale, ,Linen' }, 2);
  assert.deepEqual(outcome.row.tags, ['Sale', 'Linen']);
});

test('Category names the product type and does not also invent a collection', () => {
  /**
   * One header means one thing. `category` is a `productType` alias, so it is
   * deliberately NOT a `collections` alias — otherwise a file with a `Category`
   * column would set the type AND create a collection of the same name, and a
   * merchant would find structure they never asked for.
   */
  const outcome = mapProductRow({ Title: 'x', Price: '1', Category: 'Homeware' }, 2);

  assert.equal(outcome.row.productType, 'Homeware');
  assert.deepEqual(outcome.row.collections, []);
});

test('tags and collections are no longer reported as columns this import ignores', () => {
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'Tags', 'Collections']), []);
  // `Image Src` joined the read columns in Batch 48 (**B47-002**).
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'Image Src']), []);
});

/** A product service that records tag writes as well as creates. */
function taggingProducts(existing = new Map()) {
  const created = [];
  const tags = new Map();
  return {
    created,
    tags,
    handleOwner: async (handle) => existing.get(handle) ?? null,
    // Live rows only, like the real repository — see the note in `products()`.
    byHandle: async (handle) => {
      const owner = existing.get(handle);
      return owner && !owner.deleted ? owner : null;
    },
    setTags: async (id, list) => {
      tags.set(id, [...list]);
    },
    create: async (input) => {
      created.push(input);
      return {
        id: `prd_${created.length}`,
        handle: input.title.toLowerCase().replace(/\s+/g, '-'),
        title: input.title,
      };
    },
  };
}

const DEPTH_FILE = [
  'Title,Variant Price,Tags,Collections',
  'Linen Cushion,45.00,"Sale, Linen",Linen',
  'Wool Throw,120.00,Wool,"Linen, Nowhere"',
].join('\n');

test('tags are written for the product that carried them, and only that one', async () => {
  const products = taggingProducts();
  const report = await new ProductImportService(products, async () => 'USD').importCsv(DEPTH_FILE);

  assert.equal(report.created, 2);
  assert.equal(report.tagged, 2);
  assert.deepEqual(products.tags.get('prd_1'), ['Sale', 'Linen']);
  assert.deepEqual(products.tags.get('prd_2'), ['Wool']);
});

test('one write per collection, carrying everyone who joined it', async () => {
  /**
   * Membership is a versioned update of the collection aggregate. One write per
   * PRODUCT would be a queue of optimistic writes all expecting the same
   * version, and all but the first would lose.
   */
  const writes = [];
  const collections = {
    findByName: async (name) =>
      name === 'Linen'
        ? { id: 'col_1', version: 3, productIds: ['prd_existing'], automated: false }
        : null,
    addProducts: async (input) => {
      writes.push(input);
    },
  };

  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    collections,
  ).importCsv(DEPTH_FILE);

  assert.equal(writes.length, 1, 'one write, not one per product');
  assert.deepEqual(writes[0].productIds, ['prd_existing', 'prd_1', 'prd_2']);
  assert.equal(writes[0].expectedVersion, 3);
  assert.deepEqual(report.collectionsJoined, ['Linen']);
});

test('a collection the store does not have is named, not created', async () => {
  /**
   * A spreadsheet cell is not a decision to add structure to a store: a typo
   * would leave a merchant with a `Sumer` collection to find and delete.
   */
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    {
      findByName: async () => null,
      addProducts: async () => {
        throw new Error('nothing should be written');
      },
    },
  ).importCsv(DEPTH_FILE);

  assert.deepEqual(report.collectionsJoined, []);
  assert.deepEqual(report.collectionsNotFound.sort(), ['Linen', 'Nowhere']);
});

test('an automated collection is not joined manually', async () => {
  /**
   * Its members come from its conditions. Two sources of truth is a collection
   * that disagrees with itself, and the aggregate refuses it anyway — this
   * reports the reason rather than pushing the refusal to the merchant as a
   * failed row.
   */
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    {
      findByName: async () => ({ id: 'col_1', version: 1, productIds: [], automated: true }),
      addProducts: async () => {
        throw new Error('an automated collection must not be written to');
      },
    },
  ).importCsv(DEPTH_FILE);

  assert.deepEqual(report.collectionsJoined, []);
  assert.ok(report.collectionsNotFound.includes('Linen'));
});

// --- soft-deleted handles (B44-005) -----------------------------------------

test('a soft-deleted product still owns its address, and the row says so', async () => {
  /**
   * **B44-005.** `create` counts a soft-deleted handle as taken — deliberately,
   * so a restored product does not find its address stolen while it was away —
   * and the import asked the LIVE question, got null, and let `create`
   * disambiguate to `-2`. A merchant who deleted a product and re-imported the
   * same file got a ghost catalogue.
   *
   * Refused rather than restored: they deleted it on purpose, and bringing it
   * back with a spreadsheet's data is a bigger surprise than being told why.
   */
  const deleted = new Map([
    ['linen-cushion', { id: 'prd_old', title: 'Linen Cushion', deleted: true }],
  ]);
  const report = await new ProductImportService(taggingProducts(deleted), async () => 'USD').importCsv(
    DEPTH_FILE,
  );

  assert.equal(report.rows[0].status, 'refused');
  assert.match(report.rows[0].errors[0].message, /which is deleted — restore it/);
});

test('a live owner and a deleted one get different sentences', async () => {
  /** The merchant's next move differs: one is in front of them, one is not. */
  const live = new Map([['linen-cushion', { id: 'p', title: 'Linen Cushion', deleted: false }]]);
  const report = await new ProductImportService(taggingProducts(live), async () => 'USD').importCsv(
    DEPTH_FILE,
  );

  assert.match(report.rows[0].errors[0].message, /already there/);
  assert.doesNotMatch(report.rows[0].errors[0].message, /deleted/);
});

// --- variants: several rows are one product (B44-001) ------------------------

test('rows sharing a handle are one product, and the first row wins its fields', () => {
  /**
   * A shirt in three sizes is three rows in every real export: one carries the
   * product and the rest carry only the handle and their own option value. The
   * address is what joins them.
   */
  assert.equal(addressOf({ Handle: 'b47-shirt', Title: 'Field Shirt' }), 'b47-shirt');
  assert.equal(addressOf({ Handle: 'b47-shirt', Title: '' }), 'b47-shirt');
  // No handle: the title is the address, slugged the way `create` will slug it.
  assert.equal(addressOf({ Title: 'Field Shirt' }), 'field-shirt');
  // Neither: this row names no product, not even by implication.
  assert.equal(addressOf({ Title: '', 'Variant Price': '9.00' }), '');
});

test('option pairs come from the numbered columns a real export writes', () => {
  const pairs = optionPairsOf({
    'Option1 Name': 'Size',
    'Option1 Value': 'Small',
    'Option2 Name': 'Colour',
    'Option2 Value': 'Ecru',
    // A name with no value is the column an export always writes and this row
    // does not use — the third option on a product that has two.
    'Option3 Name': 'Material',
    'Option3 Value': '',
  });

  assert.deepEqual(pairs, [
    { name: 'Size', value: 'Small' },
    { name: 'Colour', value: 'Ecru' },
  ]);
});

test('an option keeps the order the merchant wrote, not alphabetical order', () => {
  /**
   * The matrix is generated from this and the order is what they see on the
   * product screen. Small / Medium / Large sorted alphabetically is
   * Large / Medium / Small, which reads as a mistake.
   */
  const options = optionsOf([
    { line: 2, optionValues: { Size: 'Small' }, priceAmount: '1', sku: null, inventoryQuantity: null },
    { line: 3, optionValues: { Size: 'Medium' }, priceAmount: '1', sku: null, inventoryQuantity: null },
    { line: 4, optionValues: { Size: 'Large' }, priceAmount: '1', sku: null, inventoryQuantity: null },
  ]);

  assert.deepEqual(options, [{ name: 'Size', values: ['Small', 'Medium', 'Large'] }]);
});

test('a value repeated across rows is one value, because that is what a matrix looks like', () => {
  /**
   * `Small` appears once per colour in a full matrix. `buildVariantMatrix`
   * refuses an option that repeats a value, so collapsing here is what lets a
   * complete file through at all.
   */
  const options = optionsOf([
    { line: 2, optionValues: { Size: 'Small', Colour: 'Ecru' }, priceAmount: '1', sku: null, inventoryQuantity: null },
    { line: 3, optionValues: { Size: 'Small', Colour: 'Indigo' }, priceAmount: '1', sku: null, inventoryQuantity: null },
  ]);

  assert.deepEqual(options, [
    { name: 'Size', values: ['Small'] },
    { name: 'Colour', values: ['Ecru', 'Indigo'] },
  ]);
});

test('inventory must be a whole number of units', () => {
  /**
   * `12.5` in a stock column means the file is not what this import thinks it
   * is. Rounding would put a number nobody wrote onto a shelf.
   */
  assert.deepEqual(parseInventory('7'), { quantity: 7 });
  assert.equal(parseInventory(''), null, 'blank is "not stated", not zero');
  assert.match(parseInventory('12.5').error, /whole number/);
  assert.match(parseInventory('-3').error, /negative/);
});

/** A product service that also records options and variant patches. */
function variantProducts() {
  const created = [];
  const options = new Map();
  const patches = new Map();
  const variantsById = new Map();

  return {
    created,
    options,
    patches,
    byHandle: async () => null,
    handleOwner: async () => null,
    setTags: async () => {},
    create: async (input) => {
      created.push(input);
      const id = `prd_${created.length}`;
      variantsById.set(id, { id, handle: 'p', title: input.title, version: 1, optionNames: [], variants: [] });
      return variantsById.get(id);
    },
    get: async (id) => variantsById.get(id),
    setOptions: async (id, _version, sets) => {
      options.set(id, sets);
      // The real matrix: a cartesian product of the option values, in order.
      const names = sets.map((set) => set.name);
      let combinations = [{}];
      for (const set of sets) {
        combinations = combinations.flatMap((base) =>
          set.values.map((value) => ({ ...base, [set.name]: value })),
        );
      }
      const variants = combinations.map((optionValues, index) => ({
        id: `${id}_v${index + 1}`,
        sku: null,
        optionValues,
        price: { amountMinor: 0n, currency: 'USD' },
        inventoryQuantity: 0,
      }));
      const next = { ...variantsById.get(id), optionNames: names, variants, version: 2 };
      variantsById.set(id, next);
      return next;
    },
    updateVariants: async (id, _version, list) => {
      patches.set(id, list);
      return variantsById.get(id);
    },
  };
}

const SHIRT = [
  'Handle,Title,Variant Price,Option1 Name,Option1 Value,Option2 Name,Option2 Value,Variant SKU,Variant Inventory Qty',
  'shirt,Field Shirt,60.00,Size,Small,Colour,Ecru,S-EC,4',
  'shirt,,60.00,Size,Medium,Colour,Ecru,M-EC,7',
  'shirt,,65.00,Size,Small,Colour,Indigo,S-IN,2',
  'shirt,,65.00,Size,Medium,Colour,Indigo,M-IN,0',
].join('\n');

test('four rows become one product with four variants', async () => {
  const products = variantProducts();
  const report = await new ProductImportService(products, async () => 'USD').importCsv(SHIRT);

  assert.equal(report.created, 1, 'one product, not four');
  assert.equal(report.variants, 4);
  assert.equal(products.created.length, 1);
  assert.deepEqual(products.options.get('prd_1'), [
    { name: 'Size', values: ['Small', 'Medium'] },
    { name: 'Colour', values: ['Ecru', 'Indigo'] },
  ]);
});

test('every line is reported, and the continuation rows are variants rather than products', async () => {
  /**
   * A merchant reads this table in file order. Reporting three products for a
   * shirt in three sizes is exactly the miscount the grouping removes, and
   * reporting nothing for lines 3–5 would be the silent drop B44-004 named.
   */
  const report = await new ProductImportService(variantProducts(), async () => 'USD').importCsv(SHIRT);

  assert.deepEqual(
    report.rows.map((row) => [row.line, row.status]),
    [
      [2, 'created'],
      [3, 'variant'],
      [4, 'variant'],
      [5, 'variant'],
    ],
  );
});

test('each variant is priced by its own option combination, not by position', async () => {
  /**
   * The matrix generates combinations in its own order, which is not the file's.
   * Matching by signature is what keeps the Indigo price off the Ecru shirt.
   */
  const products = variantProducts();
  await new ProductImportService(products, async () => 'USD').importCsv(SHIRT);

  const variants = await products.get('prd_1');
  const bySku = new Map(
    products.patches.get('prd_1').map((patch) => {
      const variant = variants.variants.find((entry) => entry.id === patch.id);
      return [patch.sku, { values: variant.optionValues, minor: patch.price.amountMinor, qty: patch.inventoryQuantity }];
    }),
  );

  /**
   * Every SKU against its OWN combination — not just against its price.
   *
   * The first version of this test asserted prices and the S-EC combination
   * only, and it passed when the matching was swapped to positional: the
   * matrix builds Small/Ecru, Small/Indigo, Medium/Ecru, Medium/Indigo while
   * the file lists Small/Ecru, Medium/Ecru, Small/Indigo, Medium/Indigo, so
   * two SKUs land on the wrong shirt and the prices still look right. Found by
   * falsifying against `dist` — the same shape as B46-003.
   */
  assert.deepEqual(bySku.get('S-EC').values, { Size: 'Small', Colour: 'Ecru' });
  assert.deepEqual(bySku.get('M-EC').values, { Size: 'Medium', Colour: 'Ecru' });
  assert.deepEqual(bySku.get('S-IN').values, { Size: 'Small', Colour: 'Indigo' });
  assert.deepEqual(bySku.get('M-IN').values, { Size: 'Medium', Colour: 'Indigo' });

  assert.equal(bySku.get('S-EC').minor, 6000n);
  assert.equal(bySku.get('S-IN').minor, 6500n);
  assert.equal(bySku.get('M-IN').qty, 0, 'zero stock is a number, not a missing value');
  assert.equal(bySku.get('S-EC').qty, 4);
});

test('a combination the file never listed is counted, not hidden', async () => {
  /**
   * The matrix is a cartesian product: Small/Ecru and Medium/Indigo imply four
   * combinations, and the two nobody wrote a row for exist at the product's own
   * price. A merchant who is not told is selling something they never described.
   */
  const partial = [
    'Handle,Title,Variant Price,Option1 Name,Option1 Value,Option2 Name,Option2 Value',
    'shirt,Field Shirt,60.00,Size,Small,Colour,Ecru',
    'shirt,,65.00,Size,Medium,Colour,Indigo',
  ].join('\n');

  const report = await new ProductImportService(variantProducts(), async () => 'USD').importCsv(partial);

  assert.equal(report.variants, 4);
  assert.equal(report.variantsNotPriced, 2);
});

test('a row that names no product at all is refused where it stands', async () => {
  /**
   * Attaching it to whatever came before is a guess that puts a price on the
   * wrong product.
   */
  const orphan = [
    'Handle,Title,Variant Price,Option1 Name,Option1 Value',
    'shirt,Field Shirt,60.00,Size,Small',
    ',,65.00,Size,Medium',
  ].join('\n');

  const report = await new ProductImportService(variantProducts(), async () => 'USD').importCsv(orphan);

  assert.equal(report.created, 1);
  assert.equal(report.rows[1].status, 'refused');
});

test('when the lead row is refused, its variant rows say why rather than vanishing', async () => {
  const badLead = [
    'Handle,Title,Variant Price,Option1 Name,Option1 Value',
    'shirt,Field Shirt,,Size,Small',
    'shirt,,65.00,Size,Medium',
  ].join('\n');

  const report = await new ProductImportService(variantProducts(), async () => 'USD').importCsv(badLead);

  assert.equal(report.created, 0);
  assert.equal(report.refused, 2);
  assert.match(report.rows[1].errors[0].message, /belongs to the product on line 2, which was refused/);
});

test('a product with no option columns still imports as a plain product', async () => {
  /** The single-row case every earlier batch handled must not have changed. */
  const plain = 'Title,Variant Price\nEnamel Mug,12.00';
  const report = await new ProductImportService(variantProducts(), async () => 'USD').importCsv(plain);

  assert.equal(report.created, 1);
  assert.equal(report.variants, 0);
});

// --- images (B47-002) --------------------------------------------------------

test('Image Src is read, and is no longer a column this import ignores', () => {
  const outcome = mapProductRow(
    { Title: 'Shirt', Price: '19.00', 'Image Src': 'https://old.example/shirt.png' },
    2,
  );

  assert.equal(outcome.row.imageSrc, 'https://old.example/shirt.png');
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'Image Src']), []);
  assert.deepEqual(ignoredColumns(['Title', 'Price', 'SEO Title']), ['SEO Title']);
});

test('a dead image does NOT fail the row, and the reason reaches the report', async () => {
  /**
   * **The asymmetry with tags, and it is deliberate.** A tag is part of the
   * product the merchant described and this platform writes it; an image lives
   * on somebody else's server, which by import time may be gone, slow, or
   * refusing robots. Losing a two-hundred-product catalogue to one dead link
   * would be the all-or-nothing failure this path exists to avoid — and
   * swallowing it would be the silent drop B44-004 named.
   */
  const products = taggingProducts();
  const report = await new ProductImportService(
    products,
    async () => 'USD',
    undefined,
    undefined,
    {
      attach: async () => {
        throw new Error('that address answered 404');
      },
    },
  ).importCsv('Title,Variant Price,Image Src\nShirt,19.00,https://old.example/gone.png');

  assert.equal(report.created, 1, 'the product still imports');
  assert.equal(report.imaged, 0);
  assert.equal(report.rows[0].imaged, false);
  assert.match(report.rows[0].imageError, /404/);
});

test('an image that lands is counted', async () => {
  const attached = [];
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    {
      attach: async (input) => {
        attached.push(input);
      },
    },
  ).importCsv('Title,Variant Price,Image Src\nShirt,19.00,https://old.example/shirt.png');

  assert.equal(report.imaged, 1);
  assert.equal(report.rows[0].imaged, true);
  assert.equal(report.rows[0].imageError, null);
  assert.deepEqual(attached, [
    { productId: 'prd_1', url: 'https://old.example/shirt.png', alt: 'Shirt' },
  ]);
});

test('a store with no image port reports nothing rather than failing rows', async () => {
  /**
   * The same honesty every absent capability gets: `Image Src` is listed as a
   * column that was not read, and the rows import.
   */
  const report = await new ProductImportService(taggingProducts(), async () => 'USD').importCsv(
    'Title,Variant Price,Image Src\nShirt,19.00,https://old.example/shirt.png',
  );

  assert.equal(report.created, 1);
  assert.equal(report.imaged, 0);
  assert.equal(report.rows[0].imageError, null);
});

// --- metafields (B44-001, the last column) -----------------------------------

test('a metafield column is recognised in both spellings a real export uses', () => {
  assert.deepEqual(
    metafieldColumns(['Title', 'Metafield: custom.fabric', 'information.directions', 'Body (HTML)']),
    [
      { header: 'Metafield: custom.fabric', namespace: 'custom', key: 'fabric' },
      { header: 'information.directions', namespace: 'information', key: 'directions' },
    ],
  );
});

test('an ordinary header is not read as a metafield', () => {
  /**
   * The bare `namespace.key` form is only accepted when it looks like one:
   * `Body (HTML)` must never become namespace `Body (HTML` with some key, and a
   * file of ordinary words must not sprout custom fields.
   */
  assert.deepEqual(metafieldColumns(['Body (HTML)', 'Variant Price', 'Image Src', 'Title']), []);
});

test('the two value_type vocabularies map to one, and an unknown one maps to nothing', () => {
  /**
   * The seed, the storefront and the metafield tests all write
   * `single_line_text_field`; the core domain, which owns validation, uses
   * `single_line_text`. Both are load-bearing — what would be wrong is a second
   * mapping elsewhere.
   */
  assert.equal(metafieldTypeOf('single_line_text_field'), 'single_line_text');
  assert.equal(metafieldTypeOf('number_decimal'), 'decimal');
  assert.equal(metafieldTypeOf('single_line_text'), 'single_line_text');
  assert.equal(metafieldTypeOf('something_new'), null, 'unknown means "cannot validate"');
});

test('a cell becomes the kind its definition says, or a reason', () => {
  assert.deepEqual(metafieldValueOf('integer', '7'), { value: 7 });
  assert.deepEqual(metafieldValueOf('decimal', '12.50'), { value: 12.5 });
  assert.deepEqual(metafieldValueOf('boolean', 'yes'), { value: true });
  assert.deepEqual(metafieldValueOf('single_line_text', ' Wash cool. '), { value: 'Wash cool.' });
  assert.match(metafieldValueOf('integer', '1.5').error, /not a whole number/);
  assert.match(metafieldValueOf('json', '{oops').error, /not valid JSON/);
});

/** A metafield port over a fixed set of definitions. */
function metafieldPort(definitions) {
  const written = [];
  return {
    written,
    definitions: async () => definitions,
    write: async (input) => {
      written.push({ key: input.definition.key, value: input.value });
    },
  };
}

const DEFINITIONS = [
  { id: 'def_1', namespace: 'information', key: 'directions', valueType: 'single_line_text_field' },
  { id: 'def_2', namespace: 'internal', key: 'cost_price', valueType: 'number_decimal' },
];

const META_FILE = [
  'Title,Variant Price,Metafield: information.directions,Metafield: internal.cost_price,Metafield: custom.nope',
  'Care Product,30.00,Wash cool.,12.50,anything',
].join('\n');

test('values land against their definitions, and the type is the definition’s', async () => {
  const port = metafieldPort(DEFINITIONS);
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    undefined,
    port,
  ).importCsv(META_FILE);

  assert.equal(report.metafields, 2);
  assert.deepEqual(port.written, [
    { key: 'directions', value: 'Wash cool.' },
    { key: 'cost_price', value: 12.5 },
  ]);
});

test('a column with no definition is NAMED and never written', async () => {
  /**
   * The contract this batch settles, and it is the collections rule again: the
   * import does not create definitions. Unlike a stray collection, a definition
   * invented from a typo is a field every product form then shows.
   */
  const port = metafieldPort(DEFINITIONS);
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    undefined,
    port,
  ).importCsv(META_FILE);

  assert.deepEqual(report.metafieldsWithoutDefinition, ['Metafield: custom.nope']);
  assert.ok(!port.written.some((entry) => entry.key === 'nope'));
});

test('a metafield column this import reads is not also called ignored', async () => {
  /**
   * The report contradicted itself in its first live run: three values written
   * and the same three columns listed as ignored in the next line. A report
   * that disagrees with itself is worse than one that says less.
   */
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    undefined,
    metafieldPort(DEFINITIONS),
  ).importCsv(META_FILE);

  assert.deepEqual(report.ignoredColumns, []);
});

test('a value the type refuses does not fail the row, and says which cell', async () => {
  const port = metafieldPort(DEFINITIONS);
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    undefined,
    port,
  ).importCsv(
    'Title,Variant Price,Metafield: internal.cost_price\nThing,30.00,not-a-number',
  );

  assert.equal(report.created, 1, 'a custom field is information ABOUT the product, not the product');
  assert.equal(report.metafields, 0);
  assert.match(report.rows[0].metafieldErrors[0], /cost_price: "not-a-number" is not a number/);
});

test('a definition whose type this platform cannot validate is refused, not written blind', async () => {
  /**
   * Writing a value nothing checked would put a string where a screen expects a
   * date, and the failure would surface on the storefront rather than here.
   */
  const port = metafieldPort([
    { id: 'def_x', namespace: 'custom', key: 'thing', valueType: 'some_future_type' },
  ]);
  const report = await new ProductImportService(
    taggingProducts(),
    async () => 'USD',
    undefined,
    undefined,
    undefined,
    port,
  ).importCsv('Title,Variant Price,Metafield: custom.thing\nThing,30.00,value');

  assert.deepEqual(report.metafieldsWithoutDefinition, ['Metafield: custom.thing']);
  assert.deepEqual(port.written, []);
});

// --- the product screen's custom fields (B49-003) ----------------------------

/** A metafield port with definitions, values, and a record of what it stored. */
function panelPort(definitions, values = {}) {
  const stored = { ...values };
  const cleared = [];
  return {
    stored,
    cleared,
    definitions: async () => definitions,
    valuesOf: async () => ({ ...stored }),
    save: async (_productId, definition, raw) => {
      stored[`${definition.namespace}.${definition.key}`] = raw;
    },
    clear: async (_productId, namespace, key) => {
      cleared.push(`${namespace}.${key}`);
      delete stored[`${namespace}.${key}`];
    },
  };
}

const PANEL_DEFS = [
  { id: 'd1', namespace: 'information', key: 'directions', valueType: 'single_line_text_field' },
  { id: 'd2', namespace: 'internal', key: 'cost_price', valueType: 'number_decimal' },
];

const productWithMetafields = (port) => {
  const repository = {
    findById: async (id) => (id === 'prd_1' ? { id: 'prd_1', title: 'Shirt', handle: 'shirt' } : null),
    findByHandle: async () => null,
    takenHandles: async () => new Set(),
    list: async () => ({ nodes: [], pageInfo: {} }),
    insert: async (product) => product,
    update: async (product) => product,
    replaceVariants: async () => {},
    softDelete: async () => {},
    metafields: port,
  };
  return new ProductService(repository, { slugify: (v) => v, newId: () => 'x', disambiguate: (b) => b, recordTimeline: async () => {}, emit: async () => {} }, 'store_1');
};

test('the panel is offered the store’s definitions and the product’s values', async () => {
  const port = panelPort(PANEL_DEFS, { 'information.directions': 'Wash cool.' });
  const answer = await productWithMetafields(port).metafieldsFor('prd_1');

  assert.equal(answer.definitions.length, 2);
  assert.equal(answer.values['information.directions'], 'Wash cool.');
});

test('a value whose definition was deleted is kept, and simply not offered', async () => {
  /**
   * Deleting a definition must be survivable: the value stays in the table so
   * restoring the definition brings it back, and the screen shows definitions
   * rather than values, so it is not rendered in the meantime.
   */
  const port = panelPort(PANEL_DEFS, { 'orphan.secret': 'still here' });
  const answer = await productWithMetafields(port).metafieldsFor('prd_1');

  assert.equal(answer.values['orphan.secret'], 'still here');
  assert.ok(!answer.definitions.some((entry) => entry.namespace === 'orphan'));
});

test('a save writes only fields this store defines', async () => {
  /**
   * **The rule this batch shares with the import (B44-001).** A value posted
   * for a key with no definition is refused rather than stored: a metafield
   * without a definition has no type, no validation and nothing to render it.
   */
  const port = panelPort(PANEL_DEFS);
  const service = productWithMetafields(port);

  await service.saveMetafields('prd_1', { 'information.directions': 'Line dry.' });
  assert.equal(port.stored['information.directions'], 'Line dry.');

  await assert.rejects(
    () => service.saveMetafields('prd_1', { 'invented.field': 'x' }),
    (error) => error.status === 422 && /no custom field called/.test(error.message),
  );
});

test('a blank CLEARS the value rather than storing an empty string', async () => {
  /**
   * The storefront's reader would hand a theme `''` and the theme would print
   * an empty label instead of skipping the field, so "cleared" and "empty" have
   * to be different things in the table.
   */
  const port = panelPort(PANEL_DEFS, { 'information.directions': 'Wash cool.' });

  await productWithMetafields(port).saveMetafields('prd_1', { 'information.directions': '   ' });

  assert.deepEqual(port.cleared, ['information.directions']);
  assert.equal(port.stored['information.directions'], undefined);
});

test('a product in another store is refused before its custom fields are touched', async () => {
  const port = panelPort(PANEL_DEFS);
  const service = productWithMetafields(port);

  await assert.rejects(() => service.metafieldsFor('prd_somebody_else'));
  await assert.rejects(() => service.saveMetafields('prd_somebody_else', { 'information.directions': 'x' }));
});

test('a store that cannot store custom fields REFUSES rather than reporting success', async () => {
  /** The B42-002 rule: a writer that cannot write must say so. */
  const service = productWithMetafields(undefined);
  await assert.rejects(
    () => service.saveMetafields('prd_1', { 'information.directions': 'x' }),
    (error) => error.status === 500,
  );
});

// --- the product timeline (B51-001) ------------------------------------------

/** A product service that records what the toolkit was told. */
function commentingProduct() {
  const recorded = [];
  const repository = {
    findById: async (id) => (id === 'prd_1' ? { id: 'prd_1', title: 'Shirt', handle: 'shirt' } : null),
    findByHandle: async () => null,
    takenHandles: async () => new Set(),
    list: async () => ({ nodes: [], pageInfo: {} }),
    insert: async (product) => product,
    update: async (product) => product,
    replaceVariants: async () => {},
    softDelete: async () => {},
  };
  const service = new ProductService(
    repository,
    {
      slugify: (v) => v,
      newId: () => 'x',
      disambiguate: (b) => b,
      recordTimeline: async (input) => {
        recorded.push(input);
      },
      emit: async () => {},
    },
    'store_1',
  );
  return { service, recorded };
}

test('a comment is recorded as a comment, not as a system entry', async () => {
  /**
   * `recordTimeline` has always derived the kind from whether fields changed —
   * `change` or `system` — which is right for everything the platform records
   * about itself. A merchant's note is neither, and the difference is what lets
   * the screen show it as somebody speaking.
   */
  const { service, recorded } = commentingProduct();

  await service.comment('prd_1', '  Checked against the sample.  ');

  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].kind, 'comment');
  assert.equal(recorded[0].message, 'Checked against the sample.', 'trimmed, not stored raw');
  assert.deepEqual(recorded[0].changes, []);
});

test('an empty comment is refused rather than recorded', async () => {
  const { service, recorded } = commentingProduct();

  await assert.rejects(() => service.comment('prd_1', '   '), /something in it/);
  assert.equal(recorded.length, 0);
});

test('a comment on another store’s product is refused before anything is written', async () => {
  const { service, recorded } = commentingProduct();

  await assert.rejects(() => service.comment('prd_somebody_else', 'hello'));
  assert.equal(recorded.length, 0);
});

test('an absurdly long comment is refused', async () => {
  /** A timeline row is read in a panel; a novel in one is a broken screen. */
  const { service } = commentingProduct();
  await assert.rejects(() => service.comment('prd_1', 'x'.repeat(2001)), /2000 characters/);
});
