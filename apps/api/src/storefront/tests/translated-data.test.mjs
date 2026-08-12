/**
 * Storefront · tests/translated-data.test.mjs
 * The catalogue in the shopper's language (**B52-005**).
 *
 * This is the caller `resolveTranslation` never had. What is pinned here is
 * mostly the things that would make a translated shop worse than an
 * untranslated one: a field with no translation must render its SOURCE rather
 * than a blank, every door a product comes through must translate it or the
 * first click lands back in English, and the store's own language must not pay
 * for any of it.
 *
 * One test here was rewritten after it failed to fail. It asserted that the
 * collection grid was "still a thenable", which an `async` rewrite of the same
 * code satisfies just as well — so it passed against the exact mutation it was
 * written for. What it asserts now is the thing that actually breaks when the
 * promise is not resolved first: the ids the translation reader is asked about.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { translatedData } from '../../../dist/storefront/application/translated-data.js';

const PRODUCTS = [
  { id: 'prd_1', handle: 'linen-shirt', title: 'Linen Shirt', description: 'Soft and breathable.' },
  { id: 'prd_2', handle: 'wool-coat', title: 'Wool Coat', description: 'Warm.' },
];

const FRENCH = [
  { ownerId: 'prd_1', field: 'title', locale: 'fr-CA', value: 'Chemise en lin', status: 'published', outdated: false },
  { ownerId: 'prd_1', field: 'description', locale: 'fr-CA', value: 'Douce et respirante.', status: 'published', outdated: false },
];

function reader(records = FRENCH) {
  const asked = [];
  return {
    asked,
    productByHandle: async (handle) => PRODUCTS.find((row) => row.handle === handle) ?? null,
    productsOfCollection: () => Promise.resolve(PRODUCTS),
    recommendedProducts: async () => PRODUCTS,
    search: async () => ({ products: PRODUCTS, collections: [], pages: [], articles: [], queries: [] }),
    shop: async () => ({ id: 's', handle: 'shop', name: 'Shop', domain: 'shop.test', currency: 'USD' }),
    translationsOfProducts: async (ownerIds, locales) => {
      asked.push({ ownerIds: [...ownerIds], locales: [...locales] });
      return records.filter((record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale));
    },
  };
}

test('a product page speaks the language that was asked for', async () => {
  const product = await translatedData(reader(), 'fr-CA', 'en-US').productByHandle('linen-shirt');

  assert.equal(product.title, 'Chemise en lin');
  assert.equal(product.description, 'Douce et respirante.');
  assert.equal(product.handle, 'linen-shirt', 'the address is not translated — it is the URL');
});

test('an untranslated field renders its SOURCE, not a blank', () => {
  /**
   * The rule that decides whether a half-translated shop is usable. A store
   * that has translated forty products of two hundred must show the other
   * hundred and sixty in English, not as empty cards.
   */
  return translatedData(reader(), 'fr-CA', 'en-US')
    .productByHandle('wool-coat')
    .then((product) => {
      assert.equal(product.title, 'Wool Coat');
      assert.equal(product.description, 'Warm.');
    });
});

test('a draft translation is not served', async () => {
  /**
   * Core's `resolveTranslation` returns published records only, and this test
   * exists so that stays true through the overlay: a row written as a draft
   * round-trips through the admin and must never reach a shopper.
   */
  const drafted = [{ ...FRENCH[0], value: 'Brouillon', status: 'draft' }];
  const product = await translatedData(reader(drafted), 'fr-CA', 'en-US').productByHandle('linen-shirt');

  assert.equal(product.title, 'Linen Shirt');
});

test('a regional language falls back to its language before the source', async () => {
  /**
   * `fr-CA` asks for Canadian French, then French. A merchant who translated
   * into `fr` should not have their work invisible to a `fr-CA` shopper.
   */
  const plainFrench = [{ ...FRENCH[0], locale: 'fr', value: 'Chemise' }];
  const product = await translatedData(reader(plainFrench), 'fr-CA', 'en-US').productByHandle('linen-shirt');

  assert.equal(product.title, 'Chemise');
});

test('every door a product comes through is translated', async () => {
  /**
   * A collection grid, search results and the recommendations section, not
   * just the product page — three of four would be a French collection whose
   * cards click through to English.
   */
  const data = translatedData(reader(), 'fr-CA', 'en-US');

  const grid = await data.productsOfCollection('col_1');
  assert.equal(grid[0].title, 'Chemise en lin');

  const recommended = await data.recommendedProducts('prd_2', 4);
  assert.equal(recommended[0].title, 'Chemise en lin');

  const results = await data.search('lin', 10);
  assert.equal(results.products[0].title, 'Chemise en lin');
  assert.equal(results.collections.length, 0, 'the rest of the result set is untouched');
});

test('the collection grid is RESOLVED before it is translated', async () => {
  /**
   * `productsOfCollection` is typed as returning an array and actually returns
   * a promise the drops await (the loader trap). A decorator that mapped over
   * it without resolving it first would map over a single promise object,
   * ask for translations of `undefined`, find none, and render the whole grid
   * in English — with nothing failing anywhere.
   *
   * The first version of this test asserted that the returned value was still
   * a thenable, which an `async` rewrite satisfies just as well: it passed
   * against the mutation it was written for. What is asserted now is the thing
   * that actually breaks — the ids the reader is asked about.
   */
  const data = reader();
  const grid = await translatedData(data, 'fr-CA', 'en-US').productsOfCollection('col_1');

  assert.deepEqual(data.asked[0].ownerIds, ['prd_1', 'prd_2'], 'real ids, not a promise');
  assert.equal(grid[0].title, 'Chemise en lin');
});

test('the store’s own language pays nothing for any of this', () => {
  /**
   * Returned untouched rather than wrapped: most stores publish in one
   * language, and a decorator that wraps in order to do nothing is a layer that
   * only shows up in a stack trace.
   */
  const data = reader();
  assert.equal(translatedData(data, 'en-US', 'en-US'), data);
  assert.equal(data.asked.length, 0);
});

test('a reader with no translations is left alone too', () => {
  const bare = { productByHandle: async () => PRODUCTS[0] };
  assert.equal(translatedData(bare, 'fr-CA', 'en-US'), bare);
});

test('one query for a whole page of products, over the whole fallback chain', async () => {
  const data = reader();
  await translatedData(data, 'fr-CA', 'en-US').productsOfCollection('col_1');

  assert.equal(data.asked.length, 1, 'not one per card');
  assert.deepEqual(data.asked[0].ownerIds, ['prd_1', 'prd_2']);
  assert.ok(data.asked[0].locales.includes('fr-CA') && data.asked[0].locales.includes('fr'));
});
