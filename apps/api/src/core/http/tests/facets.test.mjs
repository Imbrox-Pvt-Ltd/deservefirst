/**
 * Core · http/tests/facets.test.mjs
 * The values a merchant may filter a list by.
 *
 * **B28-STD-003.** The Products screen built its own vendor and product-type
 * choosers from `connection.nodes` — the rows on the page it happened to be
 * showing. Two failures, and the second is the one merchants hit:
 *
 *   · a catalogue longer than one page offers only the values on that page, so
 *     a vendor on page three cannot be selected; and
 *   · once a filter is applied the remaining rows all carry the filtered value,
 *     so the chooser COLLAPSES to the thing already chosen and switching means
 *     clearing first.
 *
 * Measured on the seed store before the fix: unfiltered offered three vendors,
 * and filtering by one left exactly one on offer.
 *
 * The tests below are about where the values COME FROM, which is the whole
 * defect. Asserting that a particular store has "Hydrogen Vendor" would pass
 * against the broken implementation too.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { GenericReader } from '../../../../dist/core/http/generic-list.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import {
  storefrontContext,
  withRequestContext,
} from '../../../../dist/core/tenant-context/index.js';

const STORE = 'store_1';

/** A resource shaped like the real product one, in the ways that matter here. */
const PRODUCT = {
  name: 'Product',
  entity: 'Product',
  pluralName: 'Products',
  urlSegment: 'products',
  fields: [
    { name: 'id', type: 'id' },
    // Filterable and NOT facetable: a merchant can ask for one exact title, and
    // a dropdown of every title is the catalogue rather than a filter.
    { name: 'title', type: 'string', filterable: true, searchable: true },
    { name: 'status', type: 'enum', values: ['draft', 'active', 'archived'], filterable: true },
    { name: 'vendor', type: 'string', filterable: true, facetable: true },
    { name: 'productType', type: 'string', filterable: true, facetable: true },
    // Filterable, facetable-looking, and the wrong TYPE to ask about.
    { name: 'inventoryQuantity', type: 'integer', filterable: true },
    { name: 'createdAt', type: 'datetime', filterable: true },
    // Not filterable at all.
    { name: 'internalNote', type: 'string', facetable: true },
  ],
  api: { graphql: true, rest: true, visibility: 'public' },
  screens: ['list'],
  permissions: { read: 'catalog.read', write: 'catalog.write' },
};

const BINDING = { moduleId: 'catalog', resource: PRODUCT, tableName: 'products' };

/** Records every statement and answers each read from a queue. */
function recorder(answers = []) {
  const calls = [];
  let at = 0;
  return {
    calls,
    executor: {
      async query(sql, parameters) {
        calls.push({ sql, parameters });
        return answers[at++] ?? [];
      },
      async execute(sql, parameters) {
        calls.push({ sql, parameters });
        return { affectedRows: 0 };
      },
    },
  };
}

const facetsWith = async (answers) => {
  const { calls, executor } = recorder(answers);
  const reader = new GenericReader(executor, mysqlDialect);
  const facets = await withRequestContext(storefrontContext(STORE), () => reader.facets(BINDING));
  return { facets, calls };
};

test('an enum’s values come from the declaration, not from the rows', async () => {
  /**
   * The important half is what this does NOT do: it asks the database nothing
   * about `status`. A status with no products must still be offered, or a
   * merchant wondering "why is nothing archived" has no way to ask.
   */
  const { facets, calls } = await facetsWith([]);

  assert.deepEqual(facets.status, ['draft', 'active', 'archived']);
  const askedAboutStatus = calls.some((call) => /status/i.test(call.sql));
  assert.equal(askedAboutStatus, false, 'an enum is declared, so nothing needs asking');
});

test('only a facetable string is asked about', async () => {
  /**
   * `title` is filterable and would have produced a dropdown holding every
   * product name — it did, on the first run of this endpoint against the seed
   * store. `filterable` says a field can be narrowed by; `facetable` says the
   * platform knows a short list of values worth showing.
   */
  const { calls } = await facetsWith([
    [{ vendor: 'Acme' }],
    [{ product_type: 'Snowboard' }],
  ]);

  const columns = calls.map((call) => call.sql);
  assert.equal(columns.length, 2, `expected vendor and product_type only, got ${columns.length}`);
  assert.ok(columns.some((sql) => /vendor/.test(sql)));
  assert.ok(columns.some((sql) => /product_type/.test(sql)));
  assert.ok(!columns.some((sql) => /title/.test(sql)), 'title is filterable but not a facet');
  assert.ok(!columns.some((sql) => /internal_note/.test(sql)), 'not filterable at all');
  assert.ok(!columns.some((sql) => /created_at|inventory_quantity/.test(sql)), 'wrong type to ask');
});

test('the values are asked for DISTINCT, scoped, and bounded', async () => {
  const { calls } = await facetsWith([[{ vendor: 'Acme' }], [{ product_type: 'Snowboard' }]]);
  const [vendorQuery] = calls;

  assert.match(vendorQuery.sql, /SELECT DISTINCT/, vendorQuery.sql);
  // The tenant predicate is the adapter's, not this method's — but it must be
  // there, or one store's chooser offers another's vendors.
  assert.match(vendorQuery.sql, /store_id/, vendorQuery.sql);
  assert.ok(vendorQuery.parameters.includes(STORE), JSON.stringify(vendorQuery.parameters));
  assert.match(vendorQuery.sql, /LIMIT/, 'an unbounded facet is a dropdown with a catalogue in it');
  // Soft-deleted rows are gone from the list, so their values must be gone from
  // the chooser — otherwise a merchant filters by a vendor and gets nothing.
  assert.match(vendorQuery.sql, /deleted_at/, vendorQuery.sql);
});

test('the query carries no filter — a facet list must not narrow as it is used', async () => {
  /**
   * The regression that matters. `facets` takes no query and builds none: the
   * only predicates are the tenant, the null check and the soft delete. If a
   * later change threads the current filter through here to "make the counts
   * right", the chooser starts collapsing again, which is B28-STD-003 exactly.
   */
  const { calls } = await facetsWith([[{ vendor: 'Acme' }], [{ product_type: 'Snowboard' }]]);

  for (const call of calls) {
    /**
     * Stated as the exact parameter list, which is the sharpest form available:
     * the tenant, and the row cap. A filter would have to bind a value, so any
     * third parameter means somebody threaded the merchant's current selection
     * in here.
     */
    assert.deepEqual(
      call.parameters,
      [STORE, 200],
      `a facet query binds the tenant and the cap, nothing else: ${call.sql}`,
    );

    // And no equality against the facet column itself, which is what a
    // "narrow the options too" change would add without binding anything new.
    const predicates = call.sql.slice(call.sql.indexOf('WHERE'));
    assert.ok(
      !/=\s*\?/.test(predicates.replace(/`store_id`\s*=\s*\?/, '')),
      `no value comparison belongs in a facet query: ${call.sql}`,
    );
  }
});

test('a field with no values is left out rather than offered empty', async () => {
  // An open dropdown with nothing in it reads as broken; an absent filter reads
  // as "this store does not classify by that", which is true.
  const { facets } = await facetsWith([[], [{ product_type: 'Snowboard' }]]);

  assert.equal(facets.vendor, undefined);
  assert.deepEqual(facets.productType, ['Snowboard']);
});

test('blank and whitespace values never reach the chooser', async () => {
  const { facets } = await facetsWith([
    [{ vendor: 'Acme' }, { vendor: '   ' }, { vendor: '' }, { vendor: 'Beta' }],
    [],
  ]);

  assert.deepEqual(facets.vendor, ['Acme', 'Beta']);
});

test('facets refuse to run without a store', async () => {
  /**
   * Belt and braces over the adapter's own guard: this reads across every row a
   * store has, so running it unscoped would be the widest possible leak.
   */
  const { executor } = recorder([]);
  const reader = new GenericReader(executor, mysqlDialect);

  await assert.rejects(() => reader.facets(BINDING), /store/i);
});
