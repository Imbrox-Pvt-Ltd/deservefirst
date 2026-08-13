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

const COLLECTIONS = [
  { id: 'col_1', handle: 'linen', title: 'Linen', description: 'Everything linen.' },
];
const PAGES = [{ id: 'pg_1', handle: 'about', title: 'About us', body: '<p>Hello.</p>' }];
const ARTICLES = [
  { id: 'bp_1', blogId: 'blg_1', handle: 'news', title: 'A note', body: '<p>Body.</p>', excerpt: 'Short.' },
];

const POLICIES = {
  refund: { id: 'pol_ref', policyType: 'refund', handle: 'refund-policy', title: 'Refund policy', body: '<p>30 days.</p>' },
};

const OTHER_FRENCH = [
  { ownerId: 'pol_ref', field: 'title', locale: 'fr-CA', value: 'Politique de remboursement', status: 'published', outdated: false },
  { ownerId: 'col_1', field: 'title', locale: 'fr-CA', value: 'Lin', status: 'published', outdated: false },
  { ownerId: 'pg_1', field: 'title', locale: 'fr-CA', value: 'À propos', status: 'published', outdated: false },
  { ownerId: 'bp_1', field: 'title', locale: 'fr-CA', value: 'Une note', status: 'published', outdated: false },
  { ownerId: 'bp_1', field: 'excerpt', locale: 'fr-CA', value: 'Court.', status: 'published', outdated: false },
];

function reader(records = FRENCH) {
  const asked = [];
  return {
    asked,
    collectionByHandle: async (handle) => COLLECTIONS.find((row) => row.handle === handle) ?? null,
    allCollections: async () => COLLECTIONS,
    pageByHandle: async (handle) => PAGES.find((row) => row.handle === handle) ?? null,
    articleByHandle: async (_blog, handle) => ARTICLES.find((row) => row.handle === handle) ?? null,
    articlesOfBlog: () => Promise.resolve(ARTICLES),
    policyByHandle: async (handle) =>
      Object.values(POLICIES).find((row) => row.handle === handle) ?? null,
    policies: async () => ({ ...POLICIES }),
    translationsOfEntity: async (table, ownerIds, locales) => {
      asked.push({ table, ownerIds: [...ownerIds], locales: [...locales] });
      return OTHER_FRENCH.filter(
        (record) => ownerIds.includes(record.ownerId) && locales.includes(record.locale),
      );
    },
    productByHandle: async (handle) => PRODUCTS.find((row) => row.handle === handle) ?? null,
    productsOfCollection: () => Promise.resolve(PRODUCTS),
    recommendedProducts: async () => PRODUCTS,
    search: async () => ({
      products: PRODUCTS,
      collections: COLLECTIONS,
      pages: PAGES,
      articles: ARTICLES,
      queries: [],
    }),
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
  assert.equal(results.collections.length, 1);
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

// --- the rest of the shop (B53-005) -----------------------------------------

test('a collection carries its own title in the shopper’s language', async () => {
  /**
   * The gap Batch 53 left visible: French product cards under an English
   * collection title reads as a bug, not as a partly translated shop.
   */
  const data = translatedData(reader(), 'fr-CA', 'en-US');

  const one = await data.collectionByHandle('linen');
  assert.equal(one.title, 'Lin');
  assert.equal(one.description, 'Everything linen.', 'untranslated falls back to the source');

  const all = await data.allCollections(50);
  assert.equal(all[0].title, 'Lin');
});

test('pages and articles too, including the excerpt', async () => {
  const data = translatedData(reader(), 'fr-CA', 'en-US');

  assert.equal((await data.pageByHandle('about')).title, 'À propos');

  const article = await data.articleByHandle('news', 'news');
  assert.equal(article.title, 'Une note');
  assert.equal(article.excerpt, 'Court.', 'the line a reader sees in a list');
  assert.equal(article.body, '<p>Body.</p>');
});

test('a blog index keeps the shape its caller awaits', async () => {
  // `articlesOfBlog` is typed synchronous and returns a promise — the loader
  // trap. The ids the reader is asked about are what breaks if it is mapped
  // without being resolved first.
  const data = reader();
  const articles = await translatedData(data, 'fr-CA', 'en-US').articlesOfBlog('blg_1');

  assert.equal(articles[0].title, 'Une note');
  assert.deepEqual(
    data.asked.filter((call) => call.table === 'blog_posts_translations')[0].ownerIds,
    ['bp_1'],
  );
});

test('search comes back in ONE language, not two', async () => {
  /**
   * A results page with French products and English collections is worse than
   * an untranslated one: it looks broken rather than unfinished.
   */
  const results = await translatedData(reader(), 'fr-CA', 'en-US').search('lin', 10);

  assert.equal(results.products[0].title, 'Chemise en lin');
  assert.equal(results.collections[0].title, 'Lin');
  assert.equal(results.pages[0].title, 'À propos');
  assert.equal(results.articles[0].title, 'Une note');
});

test('each family is asked for once, against its own satellite', async () => {
  const data = reader();
  await translatedData(data, 'fr-CA', 'en-US').search('lin', 10);

  const tables = data.asked.map((call) => call.table).filter(Boolean);
  assert.deepEqual(tables.sort(), [
    'blog_posts_translations',
    'collections_translations',
    'pages_translations',
  ]);
});

// --- policies (B56-004) ------------------------------------------------------

test('a policy page speaks the shopper’s language', async () => {
  /**
   * The one page a customer is told they are AGREEING to. A refund policy in a
   * language they cannot read is the least acceptable place for the source text
   * to leak through.
   */
  const policy = await translatedData(reader(), 'fr-CA', 'en-US').policyByHandle('refund-policy');

  assert.equal(policy.title, 'Politique de remboursement');
  assert.equal(policy.body, '<p>30 days.</p>', 'untranslated falls back to the source');
  assert.equal(policy.handle, 'refund-policy', 'the address is not translated');
});

test('and so does the footer’s copy of it, keyed by kind', async () => {
  /**
   * `shop.refund_policy.title` is what a theme renders in the footer of every
   * page. Translating the PAGE and not the link that reaches it would leave
   * English in the footer of a French shop — and this platform's own reference
   * theme happens not to render it, which is exactly why it is pinned here
   * rather than left to a browser check.
   */
  const byKind = await translatedData(reader(), 'fr-CA', 'en-US').policies();

  assert.equal(byKind.refund.title, 'Politique de remboursement');
  assert.equal(byKind.refund.handle, 'refund-policy', 'still keyed and addressed the same way');
});
