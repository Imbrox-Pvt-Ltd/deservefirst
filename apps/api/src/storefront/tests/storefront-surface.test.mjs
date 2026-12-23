/**
 * Storefront · tests/storefront-surface.test.mjs
 * A store without commerce is a website, and nothing on it says otherwise.
 *
 * The data double THROWS for anything about products, carts or collections.
 * Returning an empty list would pass these tests while still reading tables
 * that an install without the catalogue does not have.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import {
  FULL_SURFACE,
  SURFACE_MODULES,
  createDropContext,
  routesDrop,
  servesPath,
  surfaceFrom,
  surfaceKey,
  withoutUnavailableLinks,
} from '../../../dist/storefront/domain/index.js';
import {
  InMemoryThemeSource,
  MemoryPageCache,
  SqlStorefrontData,
} from '../../../dist/storefront/infrastructure/index.js';
import { storefrontManifest } from '../../../dist/storefront/storefront.manifest.js';
import { renderCheckoutPage } from '../../../dist/storefront/application/index.js';
import { withRequestContext, storefrontContext } from '../../../dist/core/tenant-context/index.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

/** The surface with these modules off. */
const without = (...off) => surfaceFrom(async (moduleId) => !off.includes(moduleId));
const NO_COMMERCE = await without('catalog', 'orders', 'checkout', 'gift-cards', 'customers');

const THEME = {
  'layout/theme.liquid':
    '<html><body data-template="{{ template.name }}">' +
    '{% if routes.cart_url %}<a href="{{ routes.cart_url }}">Cart {{ cart.item_count }}</a>{% endif %}' +
    '{% if routes.collections_url %}<a href="{{ routes.collections_url }}">Shop</a>{% endif %}' +
    '{% if routes.account_url %}<a href="{{ routes.account_url }}">Account</a>{% endif %}' +
    '{{ content_for_layout }}</body></html>',
  'templates/index.liquid':
    '<p>{{ shop.products_count }}/{{ shop.collections_count }}/{{ shop.vendors.size }}</p>' +
    '<p>[{{ all_products["linen"].title }}]</p>{{ "Blue" | link_to_tag }}{{ "Log in" | customer_login_link }}',
  'templates/404.liquid': '<h1>Themed not found</h1>',
  'templates/product.liquid': '<h1>{{ product.title }}</h1>',
  'templates/collection.liquid': '<h1>{{ collection.title }}</h1>',
  'templates/list-collections.liquid': '<h1>All</h1>',
  'templates/cart.liquid': '<h1>Your cart</h1>',
  'templates/page.liquid':
    '<h1>{{ page.title }}</h1>{% form "contact" %}{{ form.errors | default_errors }}' +
    '{% if form.posted_successfully? %}<p>Thanks</p>{% endif %}<input name="email">{% endform %}',
  'templates/blog.liquid': '<h1>{{ blog.title }}</h1>{% for a in blog.articles %}<a href="{{ a.url }}">{{ a.title }}</a>{% endfor %}',
  'templates/article.liquid': '<h1>{{ article.title }}</h1>',
  'templates/search.liquid': '{% for r in search.results %}<a href="{{ r.url }}">{{ r.title }}</a>{% endfor %}',
  'templates/password.liquid': '<h1>Closed</h1>',
};

const blog = { id: 'b1', handle: 'news', title: 'News' };
const article = { id: 'a1', blogId: 'b1', handle: 'hello', title: 'Hello', body: '<p>Hi</p>' };
const product = { id: 'p1', handle: 'linen', title: 'Linen', status: 'active', priceAmountMinor: '100' };

const COMMERCE_READS = [
  'productByHandle', 'productByTranslatedHandle', 'handlesOfProduct', 'collectionByHandle',
  'collectionByTranslatedHandle', 'handlesOfCollection', 'allCollections', 'translationsOfProducts',
  'variantsOfProduct', 'imagesOfProduct', 'productsOfCollection', 'productCountOfCollection',
  'productCount', 'collectionCount', 'productTypes', 'productVendors', 'collectionsOfProduct',
  'productTypesOfCollection', 'productVendorsOfCollection', 'facetsOfCollection',
  'recommendedProducts', 'availabilitiesOfVariant', 'draftRequest', 'addToRequest',
  'setRequestLine', 'draftRequestRef', 'clearRequest',
];

const content = {
  shop: async () => ({ id: 's', name: 'Journal', handle: 'j', domain: 'j.test', currency: 'EUR', enabledLocales: ['en', 'fr'] }),
  settings: async () => ({}),
  pageByHandle: async (handle) => (handle === 'contact' ? { id: 'g1', handle, title: 'Contact' } : null),
  blogByHandle: async (handle) => (handle === 'news' ? blog : null),
  articleByHandle: async (_blog, handle) => (handle === 'hello' ? article : null),
  articlesOfBlog: () => [article],
  articleCountOfBlog: () => 1,
  blogOfArticle: () => blog,
  tagsOfBlog: () => [],
  adjacentArticles: async () => ({ previous: null, next: null }),
  metafieldsOf: async () => ({}),
  policies: async () => ({}),
  policyByHandle: async () => null,
  image: () => null,
  redirects: async () => [{ from: '/products/old', to: '/blogs/news' }],
  search: async (_terms, _limit, kinds) => {
    assert.ok(!kinds?.includes('products'), 'products must not be searched');
    return { products: [product], collections: [], pages: [], articles: [article], queries: [] };
  },
  sitemapEntries: async (kind) => [{ loc: `https://j.test/${kind}` }],
};

const refusing = Object.fromEntries(
  COMMERCE_READS.map((name) => [name, () => { throw new Error(`read ${name} with commerce off`); }]),
);
const selling = {
  ...content,
  search: async () => ({ products: [product], collections: [], pages: [], articles: [article], queries: [] }),
  productByHandle: async (handle) => (handle === 'linen' ? product : null),
  collectionByHandle: async () => null,
  allCollections: async () => [],
  variantsOfProduct: () => [],
  imagesOfProduct: () => [],
  productCount: () => 1,
  collectionCount: () => 0,
  productTypes: () => [],
  productVendors: () => ['Acme'],
  draftRequest: async () => ({ items: [], currency: 'EUR' }),
};

function serve({ surface = NO_COMMERCE, data = { ...content, ...refusing }, ...over } = {}) {
  const messages = [];
  const state = { surface };
  const store = {
    storeId: 'store_1',
    theme: new InMemoryThemeSource(THEME),
    data,
    checkout: over.checkout,
    closed: over.closed,
    submissions: { contact: async (input) => messages.push(input), requestQuote: async () => assert.fail('no quotes') },
  };
  const handler = new StorefrontHandler(
    { resolve: async () => store },
    { surfaceFor: async () => state.surface, pageCache: over.pageCache },
  );
  const request = (path, extra = {}) => {
    const [pathname, query = ''] = path.split('?');
    return handler.handle({ host: 'j.test', path: pathname, query, method: 'GET', ...extra });
  };
  return { request, messages, state };
}

test('each area needs exactly the modules it is made of', async () => {
  assert.deepEqual(await without(), FULL_SURFACE);
  assert.equal(surfaceKey(FULL_SURFACE), '');
  assert.equal(surfaceKey(await without('catalog')), 'catalog,cart,checkout,giftCards');
  assert.equal(surfaceKey(await without('orders')), 'cart,checkout,giftCards');
  assert.equal(surfaceKey(await without('checkout')), 'checkout,giftCards');
  assert.equal(surfaceKey(await without('gift-cards')), 'giftCards');
  assert.equal(surfaceKey(await without('customers')), 'accounts');
  assert.equal(surfaceKey(await without('content')), 'content');
});

test('the manifest requires content and nothing that sells', () => {
  const optional = storefrontManifest.dependsOn.filter((entry) => entry.type === 'optional');
  assert.deepEqual(
    optional.map((entry) => entry.module).sort(),
    SURFACE_MODULES.filter((moduleId) => moduleId !== 'content').sort(),
  );
  assert.ok(optional.every((entry) => entry.whenMissing === 'degrade'));
});

test('content pages work and never read a commerce table', async () => {
  const { request } = serve();
  for (const path of ['/', '/blogs/news', '/blogs/news/hello', '/pages/contact', '/search?q=h', '/search', '/fr/blogs/news']) {
    const response = await request(path);
    assert.equal(response.status, 200, `${path}: ${response.body}`);
    assert.doesNotMatch(response.body, /href="[^"]*\/(cart|products|collections|account)/, path);
    assert.doesNotMatch(response.body, /href=""/, path);
  }
  const home = await request('/');
  assert.match(home.body, /<p>0\/0\/0<\/p><p>\[\]<\/p>BlueLog in/);
  const found = await request('/search?q=h');
  assert.match(found.body, /Hello/);
  assert.doesNotMatch(found.body, /Linen/);
});

test('every commerce URL is the theme\'s own 404, for reads and for writes', async () => {
  const { request } = serve();
  const paths = [
    '/products/linen', '/collections', '/collections/all', '/collections/all/products/linen',
    '/cart', '/checkout', '/checkout/abc', '/checkout/abc/confirmation', '/account', '/account/login',
    '/recommendations/products?product_id=p1&section_id=x', '/variants/v1?section_id=x', '/fr/cart',
  ];
  for (const path of paths) {
    const response = await request(path);
    assert.equal(response.status, 404, path);
    assert.match(response.body, /Themed not found/, path);
    assert.equal(response.headers['cache-control'], 'no-store', path);
  }
  for (const path of ['/cart', '/cart/add', '/cart/clear', '/cart/submit', '/checkout', '/checkout/abc/place', '/account/login', '/fr/cart/add']) {
    const response = await request(path, { method: 'POST', form: { id: 'v1', quantity: '1' } });
    assert.equal(response.status, 404, `POST ${path}`);
    assert.match(response.body, /Themed not found/, `POST ${path}`);
  }
});

test('a merchant redirect from an old product URL still leads somewhere', async () => {
  const response = await serve().request('/products/old');
  assert.equal(response.status, 301);
  assert.equal(response.headers.location, '/blogs/news');
});

test('the sitemap lists only what the store has', async () => {
  const { request } = serve();
  const index = await request('/sitemap.xml');
  assert.doesNotMatch(index.body, /sitemap_(product|collection)_/);
  assert.match(index.body, /sitemap_article_1/);
  assert.equal((await request('/sitemap_product_1.xml')).status, 404);
  assert.equal((await request('/sitemap_article_1.xml')).status, 200);
});

test('the contact form comes back to the page it was on', async () => {
  const { request, messages } = serve();
  const page = await request('/fr/pages/contact');
  assert.match(page.body, /name="return_to" value="\/fr\/pages\/contact"/);

  const form = { form_type: 'contact', return_to: '/fr/pages/contact' };
  const sent = await request('/contact', { method: 'POST', form: { ...form, email: 'a@b.test', body: 'Hello there' } });
  assert.equal(sent.headers.location, '/fr/pages/contact?posted=sent');
  assert.equal(messages.length, 1);
  assert.match((await request('/fr/pages/contact?posted=sent')).body, /Thanks/);

  const refused = await request('/contact', { method: 'POST', form: { ...form, email: 'nope', body: 'Hello there' } });
  assert.equal(refused.status, 422);
  assert.match(refused.body, /<h1>Contact<\/h1>/);

  const away = await request('/contact', { method: 'POST', form: { ...form, return_to: '//evil.test/x', email: 'a@b.test', body: 'Hello there' } });
  assert.equal(away.headers.location, '/?posted=sent');
});

test('a quote form posted to a content page creates nothing', async () => {
  const response = await serve().request('/pages/contact', {
    method: 'POST', form: { form_type: 'product', email: 'a@b.test', product_id: 'p1' },
  });
  assert.equal(response.status, 422);
});

test('a closed store shows its password page whatever is off', async () => {
  const response = await serve({ closed: true }).request('/cart');
  assert.equal(response.status, 200);
  assert.match(response.body, /Closed/);
});

test('turning the catalogue off stops a cached product page at once', async () => {
  const { request, state } = serve({ surface: FULL_SURFACE, data: selling, pageCache: new MemoryPageCache() });
  assert.equal((await request('/products/linen')).headers['x-cache'], 'miss');
  assert.equal((await request('/products/linen')).headers['x-cache'], 'hit');

  state.surface = NO_COMMERCE;
  assert.equal((await request('/products/linen')).status, 404);
  // A page that stays must lose its commerce links too, not be served as it was.
  const home = await request('/');
  assert.doesNotMatch(home.body, /Cart/);

  state.surface = FULL_SURFACE;
  assert.equal((await request('/products/linen')).status, 200);
});

test('a leftover cart cookie does not keep a visitor out of the cache', async () => {
  const { request } = serve({ pageCache: new MemoryPageCache() });
  const cookies = `df_request=${'a'.repeat(32)}`;
  await request('/', { cookies });
  assert.equal((await request('/', { cookies })).headers['x-cache'], 'hit');
});

test('with content off, blogs and pages go and the shop stays', async () => {
  const { request } = serve({ surface: await without('content'), data: selling });
  assert.equal((await request('/blogs/news')).status, 404);
  assert.equal((await request('/pages/contact')).status, 404);
  assert.equal((await request('/products/linen')).status, 200);
});

test('routes answer null for a missing area, so a theme can test them', () => {
  const context = createDropContext({ currency: 'EUR', locale: 'en', baseUrl: '', load: {} });
  const routes = routesDrop({ root: '/fr', missing: { cart: true } }, context);
  assert.equal(routes.cart_url, null);
  assert.equal(routes.collections_url, '/fr/collections');
});

test('a stored link into a missing area is blanked and others are kept', () => {
  const settings = { a: '/collections/all', b: '/pages/about', c: 'https://x.test/cart', d: 3 };
  assert.deepEqual(withoutUnavailableLinks(settings, NO_COMMERCE), { ...settings, a: '' });
  assert.deepEqual(withoutUnavailableLinks(settings, FULL_SURFACE), settings);
  assert.equal(servesPath('/checkout/abc', NO_COMMERCE), false);
});

test('tag links stay links while the catalogue is on', async () => {
  const on = createThemeEngine(defaultContext());
  assert.match(await on.render('{{ "Blue" | link_to_tag }}', {}), /href="\/collections\/all\/blue"/);
});

test('search runs no statement against a kind it was not asked for', async () => {
  const { executor, seen } = guardedRecorder([]);
  await withRequestContext(storefrontContext('store_1'), () =>
    new SqlStorefrontData(executor, 'x.test').search('linen', 5, ['pages', 'articles']),
  );
  const statements = seen.map((entry) => entry.sql).join('\n');
  assert.match(statements, /pages/);
  assert.doesNotMatch(statements, /products|collections/);
});

test('gift cards off: no field, no new card, and an applied one blocks placing', async () => {
  const view = {
    token: 't', currency: 'EUR', lines: [], subtotalMinor: 0, discountCode: null, discountMinor: 0,
    giftCardLastFour: null, giftCardMinor: 0, email: null, address: null, rates: [],
    chosenRateCode: null, methods: [], chosenMethodId: null, taxMinor: 0, payableMinor: 0,
    missing: [], placedReference: null,
  };
  assert.match(renderCheckoutPage({ ...view, error: null }), /gift_card_code/);

  const updates = [];
  let current = view;
  const checkout = {
    view: async () => current,
    update: async (_token, fields) => { updates.push(fields); return null; },
    place: async () => assert.fail('placed with a card that may not be spent'),
  };
  const { request } = serve({ surface: await without('gift-cards'), data: selling, checkout });
  assert.doesNotMatch((await request('/checkout/t')).body, /gift_card_code/);

  await request('/checkout/t', { method: 'POST', form: { gift_card_code: 'ABC', email: 'a@b.test' } });
  assert.deepEqual(updates, [{ email: 'a@b.test' }]);

  current = { ...view, giftCardLastFour: '1234', giftCardMinor: 500 };
  const refused = await request('/checkout/t/place', { method: 'POST', form: {} });
  assert.equal(refused.status, 422);
  assert.match(refused.body, /not accepting gift cards/);
  assert.match(refused.body, /gift_card_code/);
});
