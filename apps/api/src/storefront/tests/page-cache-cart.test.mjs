/**
 * Storefront · tests/page-cache-cart.test.mjs
 * The page cache stores something now, and still never serves a basket twice.
 *
 * **B82-022**: `0 of 14` paths cached, on every page, always. Two correct
 * decisions deadlocked — the handler puts `cart` in scope everywhere because the
 * reference theme's header prints `data-cart-count="{{ cart.item_count }}"`, and
 * the key is withheld whenever the render reads the cart. Both right, and the
 * result was caching infrastructure that stored nothing.
 *
 * What unblocks it is that an empty cart handed to a visitor with no cookie is
 * nobody's data: `draftRequest(null)` answers `{ items: [] }` without reading a
 * row, so the badge reads zero and zero is the right answer for every visitor
 * who arrives without one. A visitor WITH a cookie is neither stored nor served
 * from.
 *
 * So the hit is one test and the isolation is the rest of the file. The section
 * below prints the cart count exactly as the reference theme does, and the cases
 * drive real baskets of two and five items through it. Nothing in here passes if
 * either gate — the one on storing, or the one on serving — is removed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { decideCacheable, fullCacheKey } from '../../../dist/storefront/domain/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import {
  InMemoryThemeSource,
  MemoryPageCache,
} from '../../../dist/storefront/infrastructure/index.js';

/** Two shoppers, each with a real basket, and a token for each. */
const SHOPPER_A = 'a'.repeat(32);
const SHOPPER_B = 'b'.repeat(32);

const BASKETS = {
  [SHOPPER_A]: 2,
  [SHOPPER_B]: 5,
};

/** The header every page of the reference theme has, and the reason for B82-022. */
const CART_BADGE = '<span data-cart-count="{{ cart.item_count }}">cart</span>';

const themeFor = (section) =>
  new InMemoryThemeSource({
    'layout/theme.liquid': `<html><body>${CART_BADGE}{{ content_for_layout }}</body></html>`,
    'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
    'templates/product.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
    'sections/a.liquid': section,
  });

const storeWith = (theme) => ({
  storeId: 'store_1',
  theme,
  data: {
    shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD' }),
    settings: async () => ({}),
    productByHandle: async () => null,
    collectionByHandle: async () => null,
    pageByHandle: async () => null,
    blogByHandle: async () => null,
    articleByHandle: async () => null,
    variantsOfProduct: () => [],
    imagesOfProduct: () => [],
    productsOfCollection: () => [],
    productCountOfCollection: () => 0,
    image: () => null,
    redirects: async () => [],
    sitemapEntries: async () => [],
    /**
     * A basket per token, and an empty one for an absent token.
     *
     * The same contract `SqlStorefrontData` implements, which is the whole
     * basis of the design: no token means no row is read and the cart is empty
     * by construction rather than by coincidence.
     */
    draftRequest: async (token) => {
      const lines = BASKETS[token] ?? 0;
      return {
        items: Array.from({ length: lines }, (_, index) => ({
          id: `line_${index}`,
          quantity: 1,
          title: `Item ${index}`,
          variantId: `v${index}`,
          productId: `p${index}`,
          price: 100,
          handle: `item-${index}`,
        })),
        currency: 'USD',
      };
    },
  },
});

const handlerFor = (section = '<p>page</p>', options = {}) => {
  const store = storeWith(themeFor(section));
  const cache = options.pageCache ?? new MemoryPageCache();
  return {
    cache,
    handler: new StorefrontHandler(
      { resolve: async (host) => (host === 'shop.test' ? store : null) },
      { pageCache: cache, ...options },
    ),
  };
};

/** A GET, optionally carrying a shopper's cart cookie. */
const get = (handler, { token = null, ...over } = {}) =>
  handler.handle({
    host: 'shop.test',
    path: '/',
    query: '',
    method: 'GET',
    ...(token ? { cookies: `df_request=${token}` } : {}),
    ...over,
  });

/** What the badge in the markup says. */
const countIn = (response) => {
  const found = /data-cart-count="([^"]*)"/.exec(response.body);
  assert.ok(found, `no cart badge in the body: ${response.body.slice(0, 200)}`);
  return found[1];
};

// ------------------------------------------------------------- the rules

const conditions = (over = {}) => ({
  method: 'GET',
  status: 200,
  cacheKey: '/',
  hasSession: false,
  hasCart: false,
  contentType: 'text/html; charset=utf-8',
  ...over,
});

test('a visitor carrying a cart is refused by name', () => {
  const decision = decideCacheable(conditions({ hasCart: true }));
  assert.equal(decision.cacheable, false);
  assert.match(decision.reason, /carrying a cart/);
});

test('the cart is checked before the render’s own verdict', () => {
  /**
   * A carted visitor's render withholds the key as well, so without this order
   * the only reason ever printed would be the generic one — which is exactly
   * the header that made B82-022 look like a fault in `renderPage`.
   */
  const decision = decideCacheable(conditions({ hasCart: true, cacheKey: null }));
  assert.match(decision.reason, /carrying a cart/);
});

// ------------------------------------------------- through the handler

test('a page that prints the cart count is cached for visitors who have no cart', async () => {
  /**
   * The regression test for B82-022 itself. Before the fix this page answered
   * `x-cache: bypass: the render refused caching` forever, because the badge
   * above is in the layout and every render therefore read the cart.
   */
  const { handler, cache } = handlerFor();

  const first = await get(handler);
  assert.equal(first.status, 200);
  assert.equal(countIn(first), '0');
  assert.equal(
    first.headers['x-cache'],
    'miss',
    `still refusing to cache: ${first.headers['x-cache']}`,
  );

  const second = await get(handler);
  assert.equal(second.headers['x-cache'], 'hit');
  assert.equal(second.body, first.body, 'byte for byte, or it is not a cache');
  assert.ok(cache.stats().hits > 0);
});

test('a shopper with a basket is never served the cached page', async () => {
  /**
   * The gate on the LOOKUP side. The cached page says zero, and a shopper with
   * two items in their basket must not be told their basket is empty — a
   * storefront that loses somebody's cart on the next click is worse than a slow
   * one.
   */
  const { handler } = handlerFor();

  await get(handler);
  assert.equal((await get(handler)).headers['x-cache'], 'hit', 'the cache is warm');

  const shopper = await get(handler, { token: SHOPPER_A });

  assert.equal(countIn(shopper), '2', 'the shopper was served the empty-basket page');
  assert.match(shopper.headers['x-cache'], /carrying a cart/);
});

test('one shopper never receives another shopper’s basket', async () => {
  /**
   * The isolation proof. Two different carts, the same page, in both orders and
   * with a cartless visitor interleaved — no response may ever carry a count
   * that is not the asker's own.
   */
  const { handler, cache } = handlerFor();

  const a = await get(handler, { token: SHOPPER_A });
  assert.equal(countIn(a), '2');

  const b = await get(handler, { token: SHOPPER_B });
  assert.equal(countIn(b), '5', 'the second shopper received the first shopper’s count');
  assert.notEqual(countIn(b), countIn(a));

  const anonymous = await get(handler);
  assert.equal(countIn(anonymous), '0', 'a visitor with no cart was given somebody’s basket');

  const aAgain = await get(handler, { token: SHOPPER_A });
  assert.equal(countIn(aAgain), '2', 'the first shopper lost their own basket');

  const bAgain = await get(handler, { token: SHOPPER_B });
  assert.equal(countIn(bAgain), '5');

  /**
   * And the cache itself holds only the empty basket. Read out of the cache
   * directly rather than inferred from the responses, because an entry holding
   * `2` would be a leak waiting for the next cartless visitor even if every
   * response above happened to be right.
   */
  const stored = await cache.get(fullCacheKey('store_1', 0, '/ page'));
  assert.ok(stored, 'the cartless page is still stored');
  assert.match(stored.body, /data-cart-count="0"/, 'the cache is holding somebody’s basket');
  assert.doesNotMatch(stored.body, /data-cart-count="[1-9]/);
});

test('a shopper’s page is never written into the cache', async () => {
  /**
   * The gate on the STORE side, on a cold cache — so a leak here could not be
   * hidden by an entry that happened to be correct already. The shopper goes
   * FIRST, which is the order that matters: if their render were stored, the
   * stranger behind them would be handed a basket of five.
   */
  const { handler, cache } = handlerFor();

  const shopper = await get(handler, { token: SHOPPER_B });
  assert.equal(countIn(shopper), '5');
  assert.equal(cache.stats().entries, 0, 'the shopper’s page was written to the cache');

  const anonymous = await get(handler);
  assert.equal(
    countIn(anonymous),
    '0',
    'the shopper’s page was stored and replayed to a stranger',
  );
  assert.equal(anonymous.headers['x-cache'], 'miss', 'nothing should have been there to hit');
  assert.ok(cache.stats().entries > 0, 'and the anonymous one is kept');
});

test('a signed-in visitor is still refused, cart or no cart', async () => {
  // Unchanged, and worth restating: the new clause widens what may be cached
  // and must not have widened this.
  const { handler } = handlerFor();

  const session = await get(handler, { hasSession: true });
  assert.match(session.headers['x-cache'], /signed-in|carrying a cart/);

  await get(handler);
  const again = await get(handler, { hasSession: true });
  assert.notEqual(again.headers['x-cache'], 'hit', 'a signed-in visitor read the shared cache');
});
