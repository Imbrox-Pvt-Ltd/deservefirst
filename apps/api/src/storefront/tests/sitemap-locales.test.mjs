/**
 * Storefront · tests/sitemap-locales.test.mjs
 * The product sitemap, once a product has more than one address (**B58-006**).
 *
 * Batch 58 made a translated handle reachable: the router resolves it, a rename
 * leaves a 301, and the canonical and alternates name one address per language.
 * The sitemap was the fifth surface and it still emitted source addresses only,
 * so a merchant who translated their catalogue was reachable and **not
 * discoverable** — the one file whose whole job is to say "these pages exist"
 * did not know the French ones did.
 *
 * Three things have to be true of a multilingual sitemap, and the middle one is
 * the one that keeps getting written wrongly:
 *
 *   1. every published language gets its own `<url>`, at THAT language's own
 *      address — the translated handle where there is one;
 *   2. nothing listed is a URL the server answers with a redirect or a 404. A
 *      sitemap full of 301s is a sitemap a crawler learns to discount, and the
 *      two ways to earn one here are the default language's own prefix
 *      (`/en/products/…`, which 301s onto the bare path) and the prefixed
 *      SOURCE handle of a product that has a translation (which 301s onto the
 *      translated one);
 *   3. every entry carries the same alternates the page's own head does, or
 *      the shop tells a crawler two different stories about where its French
 *      version lives.
 *
 * Pinned against the SQL layer, like the other sitemap and counting tests: the
 * failure mode is a query shape, and a double that answers more easily than the
 * database is a second implementation (see `support/guarded-recorder.mjs`).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { guardedRecorder } from './support/guarded-recorder.mjs';

import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { withRequestContext, storefrontContext } from '../../../dist/core/tenant-context/index.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';

const STORE = 'store_1';

const SHOP = (locales) => ({
  id: STORE,
  handle: 'demo',
  name: 'Demo',
  base_currency: 'USD',
  default_locale: 'en',
  locales: JSON.stringify(locales),
});

const PRODUCTS = [
  { id: 'prd_1', handle: 'linen-shirt', updated_at: '2026-08-05' },
  { id: 'prd_2', handle: 'wool-coat', updated_at: '2026-08-06' },
];

/** `field = handle` rows, as `products_translations` holds them. */
const TRANSLATED = [{ owner_id: 'prd_1', locale: 'fr-CA', value: 'chemise-en-lin' }];

/**
 * Call 0 is the store, call 1 the products, call 2 the translated handles.
 *
 * Written as a function of the index rather than one array for every call,
 * because "how many queries" is itself an assertion below: a per-product lookup
 * would be five thousand round trips on a real catalogue.
 */
const run = (locales, { products = PRODUCTS, handles = TRANSLATED } = {}) => {
  const { seen, executor } = guardedRecorder((index) =>
    index === 0 ? [SHOP(locales)] : index === 1 ? products : handles,
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => data.sitemapEntries('product')).then(
    (entries) => ({ seen, entries, locs: entries.map((entry) => entry.loc) }),
  );
};

test('each language gets its own address, and the French one is the translated handle', async () => {
  /**
   * The gap itself. Before this the file listed `/products/linen-shirt` and
   * nothing else, so the address the merchant wrote — and the only one a French
   * shopper would ever see — was announced to nobody.
   */
  const { locs } = await run(['en', 'fr-CA']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/products/linen-shirt',
    'https://demo.stores.example/fr-ca/products/chemise-en-lin',
    'https://demo.stores.example/products/wool-coat',
    'https://demo.stores.example/fr-ca/products/wool-coat',
  ]);
});

test('the prefixed SOURCE handle of a translated product is NOT listed', async () => {
  /**
   * `/fr-ca/products/linen-shirt` resolves — Batch 58 kept it alive so links
   * already in the world survive a translation — and it answers **301**. It is
   * a compatibility address, not the page's address, and listing both is
   * telling a crawler the shop has two French pages for one product.
   */
  const { locs } = await run(['en', 'fr-CA']);

  assert.ok(
    !locs.includes('https://demo.stores.example/fr-ca/products/linen-shirt'),
    locs.join('\n'),
  );
});

test('the default language never appears under its own prefix', async () => {
  /**
   * This one shipped broken inside this batch and was caught by reading the
   * response: the locale list was re-folded with an empty default, so every
   * product came out three times — bare, `/en/…` and `/fr-ca/…` — and the
   * middle one 301s onto the first. Two of three URLs in that file were a
   * redirect.
   */
  const { locs } = await run(['en', 'fr-CA']);

  assert.equal(locs.length, 4, 'two products, two languages');
  assert.ok(
    locs.every((loc) => !loc.includes('/en/products/')),
    locs.join('\n'),
  );
});

test('a product nobody translated is still listed in every language', async () => {
  /**
   * The prefixed source handle IS that product's French address — the router
   * serves it, and it is not a redirect — so withholding it would hide a page
   * that exists. Only a product WITH a translation loses its prefixed source.
   */
  const { locs } = await run(['en', 'fr-CA']);

  assert.ok(locs.includes('https://demo.stores.example/fr-ca/products/wool-coat'));
});

test('every entry carries each language’s own address as an alternate', async () => {
  const { entries } = await run(['en', 'fr-CA']);

  assert.deepEqual(entries[0].alternates, [
    { hreflang: 'en', href: 'https://demo.stores.example/products/linen-shirt' },
    { hreflang: 'fr-CA', href: 'https://demo.stores.example/fr-ca/products/chemise-en-lin' },
    { hreflang: 'x-default', href: 'https://demo.stores.example/products/linen-shirt' },
  ]);
  assert.deepEqual(
    entries[1].alternates,
    entries[0].alternates,
    'both addresses of one product agree about where its languages are',
  );
});

test('a monolingual shop gets exactly what it got before, with no alternates', async () => {
  /**
   * Most stores. A language feature that changes the output of a store which
   * uses one language has broken something for everybody to serve nobody.
   */
  const { entries, locs, seen } = await run(['en']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/products/linen-shirt',
    'https://demo.stores.example/products/wool-coat',
  ]);
  assert.equal(entries[0].alternates, undefined);
  assert.equal(seen.length, 2, 'and it does not ask about translations at all');
});

test('the translated handles come back in ONE query, not one per product', async () => {
  const { seen } = await run(['en', 'fr-CA']);

  assert.equal(seen.length, 3, 'store, products, handles');
  assert.match(seen[2].sql, /`products_translations`/);
  assert.match(seen[2].sql, /`owner_id` IN \(\?, \?\)/, 'both products in one round trip');
});

test('a draft translation is not an address here either', async () => {
  /**
   * The router serves published translations only, so a sitemap that ignored
   * `status` would announce an address that 404s — the exact failure this file
   * exists to prevent, arriving from the other direction.
   */
  const { seen } = await run(['en', 'fr-CA']);

  assert.ok(seen[2].parameters.includes('published'), seen[2].parameters.join(','));
  assert.ok(seen[2].parameters.includes('handle'), 'and only the handle field');
  assert.ok(seen[2].parameters.includes('fr-CA'), 'and only languages other than the default');
  assert.ok(!seen[2].parameters.includes('en'), 'the default has no translated address');
});

test('a blank translation falls back to the source address rather than emitting /fr-ca/products/', async () => {
  /**
   * A cleared handle is a row with an empty value until the panel deletes it.
   * Trusting it would produce `…/fr-ca/products/`, which is the collection
   * listing at best and a 404 at worst.
   */
  const { locs } = await run(['en', 'fr-CA'], {
    handles: [{ owner_id: 'prd_1', locale: 'fr-CA', value: '   ' }],
  });

  assert.ok(locs.includes('https://demo.stores.example/fr-ca/products/linen-shirt'));
  assert.ok(
    locs.every((loc) => !loc.endsWith('/products/')),
    locs.join('\n'),
  );
});

test('the product query is still scoped and still skips drafts', async () => {
  const { seen } = await run(['en', 'fr-CA']);

  assert.match(seen[1].sql, /`deleted_at` IS NULL/);
  assert.deepEqual(seen[1].parameters, [STORE, 'active', STORE, true, 2500, 0], 'bounded to one file, hidden records looked up in this store');
});

// --- collections, the same file one entity along (B59-004) -------------------

const COLLECTIONS = [
  { id: 'col_1', handle: 'linen', updated_at: '2026-08-06' },
  { id: 'col_2', handle: 'sale', updated_at: '2026-08-07' },
];

const COLLECTION_HANDLES = [{ owner_id: 'col_1', locale: 'fr-CA', value: 'vetements-en-lin' }];

const runCollections = (locales, { rows = COLLECTIONS, handles = COLLECTION_HANDLES } = {}) => {
  const { seen, executor } = guardedRecorder((index) =>
    index === 0 ? [SHOP(locales)] : index === 1 ? rows : handles,
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () =>
    data.sitemapEntries('collection'),
  ).then((entries) => ({ seen, entries, locs: entries.map((entry) => entry.loc) }));
};

test('a collection sitemap emits each language’s own address', async () => {
  /**
   * **B59-004.** Products got this in Batch 59 and collections went through
   * `urlsFrom`, which takes a flat prefix — so on a bilingual store this file
   * announced the English address of a page that also had a French one, and
   * the two files in the same index disagreed about how many languages the
   * shop had.
   */
  const { locs } = await runCollections(['en', 'fr-CA']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/collections/linen',
    'https://demo.stores.example/fr-ca/collections/vetements-en-lin',
    'https://demo.stores.example/collections/sale',
    'https://demo.stores.example/fr-ca/collections/sale',
  ]);
});

test('neither 301 is listed for a collection either', async () => {
  /**
   * The same two addresses that must never appear in the product file: the
   * default language under its own prefix, and the prefixed SOURCE handle of a
   * collection that has a translation.
   */
  const { locs } = await runCollections(['en', 'fr-CA']);

  assert.ok(!locs.includes('https://demo.stores.example/fr-ca/collections/linen'), locs.join('\n'));
  assert.ok(
    locs.every((loc) => !loc.includes('/en/collections/')),
    locs.join('\n'),
  );
});

test('a collection carries the same alternates its page emits', async () => {
  const { entries } = await runCollections(['en', 'fr-CA']);

  assert.deepEqual(entries[0].alternates, [
    { hreflang: 'en', href: 'https://demo.stores.example/collections/linen' },
    { hreflang: 'fr-CA', href: 'https://demo.stores.example/fr-ca/collections/vetements-en-lin' },
    { hreflang: 'x-default', href: 'https://demo.stores.example/collections/linen' },
  ]);
});

test('a monolingual shop’s collection file is what it always was', async () => {
  const { entries, locs, seen } = await runCollections(['en']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/collections/linen',
    'https://demo.stores.example/collections/sale',
  ]);
  assert.equal(entries[0].alternates, undefined);
  assert.equal(seen.length, 2, 'and no translations query at all');
});

test('collections are not filtered by a status they do not have', async () => {
  /**
   * There is no `status` column on a collection — it is visible because it
   * exists — and the pre-existing `urlsFrom` call passed no published
   * condition. Filtering on one would hide every collection ever made.
   */
  const { seen } = await runCollections(['en', 'fr-CA']);

  assert.ok(!seen[1].sql.includes('status'), seen[1].sql);
  assert.match(seen[1].sql, /`deleted_at` IS NULL/);
  assert.deepEqual(seen[1].parameters, [STORE, STORE, true, 2500, 0]);
});

test('the translated collection handles come back in one query, published only', async () => {
  const { seen } = await runCollections(['en', 'fr-CA']);

  assert.equal(seen.length, 3, 'store, collections, handles');
  assert.match(seen[2].sql, /`collections_translations`/);
  assert.match(seen[2].sql, /`owner_id` IN \(\?, \?\)/);
  assert.ok(seen[2].parameters.includes('published'), seen[2].parameters.join(','));
  assert.ok(seen[2].parameters.includes('handle'));
  assert.ok(seen[2].parameters.includes('fr-CA'));
  assert.ok(!seen[2].parameters.includes('en'), 'the default has no translated address');
});

test('a collection addressed by its translated handle is read published-only', async () => {
  /**
   * The router's own lookup, at the layer where the rule actually lives: the
   * join carries `field = handle`, `status = 'published'` and the collection's
   * own `deleted_at IS NULL`, so a draft translation is not an address and a
   * translated address cannot reach a collection the source address would
   * refuse to show.
   */
  const { seen, executor } = guardedRecorder([{ id: 'col_1', handle: 'linen', title: 'Linen' }]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.collectionByTranslatedHandle('vetements-en-lin', ['fr-CA']),
  );

  assert.equal(row.id, 'col_1');
  assert.equal(row.handle, 'linen', 'the SOURCE handle, which the alternates need');
  assert.match(seen[0].sql, /`collections_translations`/);
  assert.match(seen[0].sql, /`c`\.\*/, 'p.* behind the alias, not a second copy of the schema');
  assert.match(seen[0].sql, /`c`\.`deleted_at` IS NULL/);
  // The join's own values first, then the store predicate the guard requires,
  // then the language and the limit — read off the statement rather than
  // assumed, because a value bound out of placeholder order is the failure
  // that produces a plausible empty result and throws nothing.
  assert.deepEqual(seen[0].parameters, [
    STORE,
    'handle',
    'published',
    'vetements-en-lin',
    STORE,
    'fr-CA',
    1,
  ]);
});

test('a store with no other languages never asks about translated collections', async () => {
  const { seen, executor } = guardedRecorder([]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.collectionByTranslatedHandle('vetements-en-lin', []),
  );

  assert.equal(row, null);
  assert.deepEqual(seen, []);
});

// --- pages, the third entity (B59-004) ---------------------------------------

const PAGES = [
  { id: 'pg_1', handle: 'about', updated_at: '2026-08-06' },
  { id: 'pg_2', handle: 'contact', updated_at: '2026-08-07' },
];

const PAGE_HANDLES = [{ owner_id: 'pg_1', locale: 'fr-CA', value: 'a-propos' }];

const runPages = (locales, { rows = PAGES, handles = PAGE_HANDLES } = {}) => {
  const { seen, executor } = guardedRecorder((index) =>
    index === 0 ? [SHOP(locales)] : index === 1 ? rows : handles,
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => data.sitemapEntries('page')).then(
    (entries) => ({ seen, entries, locs: entries.map((entry) => entry.loc) }),
  );
};

test('a page sitemap emits each language’s own address', async () => {
  const { locs } = await runPages(['en', 'fr-CA']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/pages/about',
    'https://demo.stores.example/fr-ca/pages/a-propos',
    'https://demo.stores.example/pages/contact',
    'https://demo.stores.example/fr-ca/pages/contact',
  ]);
});

test('neither 301 is listed for a page either', async () => {
  const { locs } = await runPages(['en', 'fr-CA']);

  assert.ok(!locs.includes('https://demo.stores.example/fr-ca/pages/about'), locs.join('\n'));
  assert.ok(
    locs.every((loc) => !loc.includes('/en/pages/')),
    locs.join('\n'),
  );
});

test('an UNPUBLISHED page is listed in no language at all', async () => {
  /**
   * The condition the old `urlsFrom` call carried and this must not lose: a
   * draft page 404s, so listing one — in any language — points a crawler at a
   * page the store deliberately does not serve. Read off the bound parameters
   * rather than the text, because `published` is a value now and not a literal.
   */
  const { seen } = await runPages(['en', 'fr-CA']);

  assert.deepEqual(seen[1].parameters, [STORE, 'published', STORE, true, 2500, 0]);
  assert.match(seen[1].sql, /`deleted_at` IS NULL/);
});

test('a page carries the same alternates its own head emits', async () => {
  const { entries } = await runPages(['en', 'fr-CA']);

  assert.deepEqual(entries[0].alternates, [
    { hreflang: 'en', href: 'https://demo.stores.example/pages/about' },
    { hreflang: 'fr-CA', href: 'https://demo.stores.example/fr-ca/pages/a-propos' },
    { hreflang: 'x-default', href: 'https://demo.stores.example/pages/about' },
  ]);
  assert.equal(entries[0].priority, 0.5, 'the priority pages have always had');
});

test('a monolingual shop’s page file is what it always was', async () => {
  const { entries, locs, seen } = await runPages(['en']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/pages/about',
    'https://demo.stores.example/pages/contact',
  ]);
  assert.equal(entries[0].alternates, undefined);
  assert.equal(seen.length, 2, 'and no translations query at all');
});

test('the translated page handles come back in one query, published only', async () => {
  const { seen } = await runPages(['en', 'fr-CA']);

  assert.equal(seen.length, 3, 'store, pages, handles');
  assert.match(seen[2].sql, /`pages_translations`/);
  assert.match(seen[2].sql, /`owner_id` IN \(\?, \?\)/);
  assert.ok(seen[2].parameters.includes('published'), seen[2].parameters.join(','));
  assert.ok(seen[2].parameters.includes('handle'));
  assert.ok(!seen[2].parameters.includes('en'), 'the default has no translated address');
});

test('a page addressed by its translated handle is read published-only', async () => {
  /**
   * The router's own lookup, at the layer where the rule lives. `p.status`
   * repeats the source lookup's publication filter: an unpublished page must
   * not be reachable through its French address (**H**).
   */
  const { seen, executor } = guardedRecorder([
    { id: 'pg_1', handle: 'about', title: 'About us', body: '<p>x</p>' },
  ]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.pageByTranslatedHandle('a-propos', ['fr-CA']),
  );

  assert.equal(row.id, 'pg_1');
  assert.equal(row.handle, 'about', 'the SOURCE handle, which the alternates need');
  assert.match(seen[0].sql, /`pages_translations`/);
  assert.match(seen[0].sql, /`p`\.\*/, 'the alias, not a second copy of the schema');
  assert.match(seen[0].sql, /`p`\.`deleted_at` IS NULL/);
  assert.deepEqual(seen[0].parameters, [
    STORE,
    'handle',
    'published',
    'a-propos',
    STORE,
    'fr-CA',
    'published',
    1,
  ]);
});

test('a store with no other languages never asks about translated pages', async () => {
  const { seen, executor } = guardedRecorder([]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.pageByTranslatedHandle('a-propos', []),
  );

  assert.equal(row, null);
  assert.deepEqual(seen, []);
});

// --- articles, two handles in one address (B61-004) --------------------------

const POSTS = [
  { id: 'bp_1', handle: 'caring-for-linen', blog_id: 'blg_1', blog_handle: 'news', updated_at: '2026-08-06' },
  { id: 'bp_2', handle: 'summer-linen', blog_id: 'blg_1', blog_handle: 'news', updated_at: '2026-08-07' },
];

const POST_HANDLES = [{ owner_id: 'bp_1', locale: 'fr-CA', value: 'prendre-soin-du-lin' }];

/**
 * Call 3 is new in Batch 63: the blogs' OWN translated handles, because the
 * blog segment of an article address moves per language too (**B62-004**).
 */
const runArticles = (locales, { rows = POSTS, handles = POST_HANDLES, blogHandles = [] } = {}) => {
  const { seen, executor } = guardedRecorder((index) =>
    index === 0 ? [SHOP(locales)] : index === 1 ? rows : index === 2 ? handles : blogHandles,
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => data.sitemapEntries('article')).then(
    (entries) => ({ seen, entries, locs: entries.map((entry) => entry.loc) }),
  );
};

test('an article sitemap moves the POST segment and keeps the BLOG segment', async () => {
  /**
   * The dual-handle decision, as a file: `news` in both languages, the post
   * handle in its own. A `/fr-ca/blogs/nouvelles/…` here would be a URL no
   * router serves, because a blog has no translated address.
   */
  const { locs } = await runArticles(['en', 'fr-CA']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/blogs/news/caring-for-linen',
    'https://demo.stores.example/fr-ca/blogs/news/prendre-soin-du-lin',
    'https://demo.stores.example/blogs/news/summer-linen',
    'https://demo.stores.example/fr-ca/blogs/news/summer-linen',
  ]);
});

test('neither 301 is listed for an article either', async () => {
  const { locs } = await runArticles(['en', 'fr-CA']);

  assert.ok(
    !locs.includes('https://demo.stores.example/fr-ca/blogs/news/caring-for-linen'),
    locs.join('\n'),
  );
  assert.ok(
    locs.every((loc) => !loc.includes('/en/blogs/')),
    locs.join('\n'),
  );
});

test('a SCHEDULED post is listed in no language at all', async () => {
  /**
   * `published` is not `live`, and a sitemap is the worst place to confuse
   * them — announcing an embargoed post early, now in two languages. The date
   * predicate is SQL rather than a bound value, so it is read off the text.
   */
  const { seen } = await runArticles(['en', 'fr-CA']);

  assert.match(seen[1].sql, /`p`\.`published_at` <= CURRENT_TIMESTAMP\(3\)/);
  assert.match(seen[1].sql, /`p`\.`published_at` IS NOT NULL/);
  assert.match(seen[1].sql, /`p`\.`deleted_at` IS NULL/);
  assert.match(seen[1].sql, /`b`\.`deleted_at` IS NULL/);
});

test('an article carries alternates that keep the blog segment', async () => {
  const { entries } = await runArticles(['en', 'fr-CA']);

  assert.deepEqual(entries[0].alternates, [
    { hreflang: 'en', href: 'https://demo.stores.example/blogs/news/caring-for-linen' },
    {
      hreflang: 'fr-CA',
      href: 'https://demo.stores.example/fr-ca/blogs/news/prendre-soin-du-lin',
    },
    { hreflang: 'x-default', href: 'https://demo.stores.example/blogs/news/caring-for-linen' },
  ]);
  assert.equal(entries[0].priority, 0.6, 'the priority articles have always had');
});

test('a post under a DIFFERENT blog keeps its own blog segment', async () => {
  /**
   * The per-row base path, which is what makes an article different from every
   * entity before it: two posts in two blogs must not borrow each other's
   * container.
   */
  const { locs } = await runArticles(['en', 'fr-CA'], {
    rows: [
      { id: 'bp_1', handle: 'caring-for-linen', blog_id: 'blg_1', blog_handle: 'news', updated_at: '2026-08-06' },
      { id: 'bp_3', handle: 'lookbook', blog_id: 'blg_2', blog_handle: 'style', updated_at: '2026-08-07' },
    ],
  });

  assert.ok(locs.includes('https://demo.stores.example/fr-ca/blogs/style/lookbook'), locs.join('\n'));
  assert.ok(
    locs.every((loc) => !loc.includes('/blogs/news/lookbook')),
    locs.join('\n'),
  );
});

test('a monolingual shop’s article file is what it always was', async () => {
  const { entries, locs, seen } = await runArticles(['en']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/blogs/news/caring-for-linen',
    'https://demo.stores.example/blogs/news/summer-linen',
  ]);
  assert.equal(entries[0].alternates, undefined);
  assert.equal(seen.length, 2, 'and no translations query at all');
});

test('the translated post handles come back in one query, published only', async () => {
  const { seen } = await runArticles(['en', 'fr-CA']);

  assert.equal(seen.length, 4, 'store, posts, post handles, blog handles');
  assert.match(seen[2].sql, /`blog_posts_translations`/);
  assert.match(seen[2].sql, /`owner_id` IN \(\?, \?\)/);
  assert.ok(seen[2].parameters.includes('published'), seen[2].parameters.join(','));
  assert.ok(seen[2].parameters.includes('handle'));
  assert.ok(!seen[2].parameters.includes('en'), 'the default has no translated address');
});

test('an article addressed by its translated handle repeats EVERY visibility rule', async () => {
  /**
   * The one that matters most in this batch. The source lookup carries four
   * conditions — the blog's handle, `status = 'published'`, `LIVE_ARTICLE`,
   * and two `deleted_at` checks — and the translated lookup must carry all of
   * them, not merely the join. Anything less is a second door into a post the
   * first one refuses to serve.
   */
  const { seen, executor } = guardedRecorder([
    { id: 'bp_1', handle: 'caring-for-linen', title: 'Caring for linen' },
  ]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.articleByTranslatedHandle('news', 'prendre-soin-du-lin', ['fr-CA']),
  );

  assert.equal(row.id, 'bp_1');
  assert.equal(row.handle, 'caring-for-linen', 'the SOURCE handle, which the alternates need');
  assert.match(seen[0].sql, /`blog_posts_translations`/);
  assert.match(seen[0].sql, /`a`\.\*/, 'the alias, not a second copy of the schema');
  assert.match(seen[0].sql, /`a`\.`published_at` <= CURRENT_TIMESTAMP\(3\)/);
  assert.match(seen[0].sql, /`a`\.`deleted_at` IS NULL/);
  assert.match(seen[0].sql, /`b`\.`deleted_at` IS NULL/);
  assert.ok(seen[0].parameters.includes('news'), 'matched on the blog’s SOURCE handle');
  assert.ok(seen[0].parameters.includes('published'));
  assert.ok(seen[0].parameters.includes('prendre-soin-du-lin'));
});

test('a store with no other languages never asks about translated articles', async () => {
  const { seen, executor } = guardedRecorder([]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.articleByTranslatedHandle('news', 'prendre-soin-du-lin', []),
  );

  assert.equal(row, null);
  assert.deepEqual(seen, []);
});

// --- blogs, and the segment they own in every post URL (B62-004) -------------

const BLOGS = [
  { id: 'blg_1', handle: 'news', updated_at: '2026-08-06' },
  { id: 'blg_2', handle: 'style', updated_at: '2026-08-07' },
];

const BLOG_HANDLES = [{ owner_id: 'blg_1', locale: 'fr-CA', value: 'nouvelles' }];

const runBlogs = (locales, { rows = BLOGS, handles = BLOG_HANDLES } = {}) => {
  const { seen, executor } = guardedRecorder((index) =>
    index === 0 ? [SHOP(locales)] : index === 1 ? rows : handles,
  );
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  return withRequestContext(storefrontContext(STORE), () => data.sitemapEntries('blog')).then(
    (entries) => ({ seen, entries, locs: entries.map((entry) => entry.loc) }),
  );
};

test('a blog sitemap emits each language’s own address', async () => {
  const { locs } = await runBlogs(['en', 'fr-CA']);

  assert.deepEqual(locs, [
    'https://demo.stores.example/blogs/news',
    'https://demo.stores.example/fr-ca/blogs/nouvelles',
    'https://demo.stores.example/blogs/style',
    'https://demo.stores.example/fr-ca/blogs/style',
  ]);
});

test('neither 301 is listed for a blog either', async () => {
  const { locs } = await runBlogs(['en', 'fr-CA']);

  assert.ok(!locs.includes('https://demo.stores.example/fr-ca/blogs/news'), locs.join('\n'));
  assert.ok(
    locs.every((loc) => !loc.includes('/en/blogs/')),
    locs.join('\n'),
  );
});

test('a blog is not filtered by a publication rule it does not have', async () => {
  /**
   * There is no `status` on a blog — the index of a blog with no live posts is
   * still a page the theme renders, which is what `urlsFrom` applied before.
   */
  const { seen } = await runBlogs(['en', 'fr-CA']);

  assert.ok(!seen[1].sql.includes('status'), seen[1].sql);
  assert.match(seen[1].sql, /`deleted_at` IS NULL/);
  assert.deepEqual(seen[1].parameters, [STORE, STORE, true, 2500, 0]);
});

test('the translated blog handles come back in one query, published only', async () => {
  const { seen } = await runBlogs(['en', 'fr-CA']);

  assert.equal(seen.length, 3, 'store, blogs, handles');
  assert.match(seen[2].sql, /`blogs_translations`/);
  assert.ok(seen[2].parameters.includes('published'), seen[2].parameters.join(','));
  assert.ok(seen[2].parameters.includes('handle'));
  assert.ok(!seen[2].parameters.includes('en'), 'the default has no translated address');
});

test('a blog addressed by its translated handle is read like the source one', async () => {
  const { seen, executor } = guardedRecorder([{ id: 'blg_1', handle: 'news', title: 'News' }]);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect);
  const row = await withRequestContext(storefrontContext(STORE), () =>
    data.blogByTranslatedHandle('nouvelles', ['fr-CA']),
  );

  assert.equal(row.id, 'blg_1');
  assert.equal(row.handle, 'news', 'the SOURCE handle, which the post lookup needs');
  assert.match(seen[0].sql, /`blogs_translations`/);
  assert.match(seen[0].sql, /`b`\.\*/, 'the alias, not a second copy of the schema');
  assert.match(seen[0].sql, /`b`\.`deleted_at` IS NULL/);
  assert.deepEqual(seen[0].parameters, [STORE, 'handle', 'published', 'nouvelles', STORE, 'fr-CA', 1]);
});

test('an article’s BLOG segment moves per language too', async () => {
  /**
   * The change Batch 63 makes to a file Batch 62 shipped. With the blog
   * translated, the French address of a post under it is
   * `/fr-ca/blogs/nouvelles/…` — both segments in the reader's language, each
   * falling back to its own source handle.
   */
  const { locs } = await runArticles(['en', 'fr-CA'], { blogHandles: BLOG_HANDLES });

  assert.deepEqual(locs, [
    'https://demo.stores.example/blogs/news/caring-for-linen',
    'https://demo.stores.example/fr-ca/blogs/nouvelles/prendre-soin-du-lin',
    'https://demo.stores.example/blogs/news/summer-linen',
    'https://demo.stores.example/fr-ca/blogs/nouvelles/summer-linen',
  ]);
});

test('a post under an UNtranslated blog keeps the source segment', async () => {
  /**
   * Two blogs, one translated and one not: each post's address takes its own
   * blog's handle in this language, not the first blog's.
   */
  const { locs } = await runArticles(['en', 'fr-CA'], {
    rows: [
      { id: 'bp_1', handle: 'caring-for-linen', blog_id: 'blg_1', blog_handle: 'news', updated_at: '2026-08-06' },
      { id: 'bp_3', handle: 'lookbook', blog_id: 'blg_2', blog_handle: 'style', updated_at: '2026-08-07' },
    ],
    handles: [],
    blogHandles: BLOG_HANDLES,
  });

  assert.deepEqual(locs, [
    'https://demo.stores.example/blogs/news/caring-for-linen',
    'https://demo.stores.example/fr-ca/blogs/nouvelles/caring-for-linen',
    'https://demo.stores.example/blogs/style/lookbook',
    'https://demo.stores.example/fr-ca/blogs/style/lookbook',
  ]);
});

test('an article’s alternates carry both segments in each language', async () => {
  const { entries } = await runArticles(['en', 'fr-CA'], { blogHandles: BLOG_HANDLES });

  assert.deepEqual(entries[0].alternates, [
    { hreflang: 'en', href: 'https://demo.stores.example/blogs/news/caring-for-linen' },
    {
      hreflang: 'fr-CA',
      href: 'https://demo.stores.example/fr-ca/blogs/nouvelles/prendre-soin-du-lin',
    },
    { hreflang: 'x-default', href: 'https://demo.stores.example/blogs/news/caring-for-linen' },
  ]);
});
