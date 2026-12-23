/**
 * apps/api · tests/blog-only-storefront.e2e.test.mjs
 * One running store, its modules turned off and on through the admin API, and
 * every kind of storefront URL asked for each time.
 *
 * Run `tools/platform-cli/src/seed-blog-store.mjs` against the same database
 * first. SKIPPED unless `API_TEST_URL` and `DF_BLOG_STORE_ORIGIN` both name the
 * stack, because it signs in and changes the seeded store's module state. It
 * leaves that store the way the seed made it, with commerce off.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { BLOG_STORE, COMMERCE_MODULES } from '../../../tools/platform-cli/src/seed-blog-store.mjs';
import { apiBaseUrl, skipNote } from './stack.mjs';

const API = apiBaseUrl();
const ORIGIN = String(process.env.DF_BLOG_STORE_ORIGIN ?? '').trim() || null;
const V = '2026-01';

let cookie = null;

const api = (method, path, body) =>
  fetch(`${API}/${V}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

const setModules = async (enabled) => {
  for (const moduleId of enabled ? [...COMMERCE_MODULES].reverse() : COMMERCE_MODULES) {
    const response = await api('PUT', `/platform/store-modules/${moduleId}`, { enabled });
    assert.equal(response.status, 200, `${moduleId}: ${await response.text()}`);
  }
};

const get = (path) => fetch(`${ORIGIN}${path}`, { redirect: 'manual' });
const post = (path, fields) =>
  fetch(`${ORIGIN}${path}`, { method: 'POST', redirect: 'manual', body: new URLSearchParams(fields) });

const CONTENT = [
  '/', '/blogs/news', '/blogs/news/welcome', '/pages/about', '/pages/contact',
  '/policies/privacy-policy', '/search', '/search?q=linen', '/sitemap.xml',
  '/sitemap_article_1.xml', '/sitemap_blog_1.xml', '/sitemap_page_1.xml', '/robots.txt',
];
const COMMERCE = [
  '/products/linen-shirt', '/collections', '/collections/all', '/collections/workwear',
  '/collections/all/products/linen-shirt', '/cart', '/sitemap_product_1.xml', '/sitemap_collection_1.xml',
];

before(async () => {
  if (!API || !ORIGIN) {
    console.log(skipNote('running stack', 'API_TEST_URL and DF_BLOG_STORE_ORIGIN'));
    return;
  }
  const { email, password, store } = BLOG_STORE;
  const { data: flow } = await (await api('POST', '/auth/login', { email })).json();
  const signedIn = await api('POST', '/auth/login', { rid: flow.rid, email, password });
  const session = /df_session=([^;]*)/.exec(signedIn.headers.get('set-cookie') ?? '');
  assert.ok(session, `could not sign in as ${email}: is the blog store seeded?`);
  cookie = `df_session=${session[1]}`;
  assert.equal((await api('POST', '/auth/switch-store', { storeId: store })).status, 200);
});

after(async () => {
  if (cookie) await setModules(false);
});

describe('a store over HTTP, with commerce off and on', () => {
  test('off: the website answers and every commerce URL is a 404', async (t) => {
    if (!cookie) return t.skip();
    await setModules(false);
    for (const path of CONTENT) assert.equal((await get(path)).status, 200, path);
    for (const path of [...COMMERCE, '/checkout/abc', '/account', '/account/login']) {
      assert.equal((await get(path)).status, 404, path);
    }
    // Each built-in theme marks its page in its own way.
    for (const path of ['/products/linen-shirt', '/cart', '/account', '/checkout/abc']) {
      assert.match(await (await get(path)).text(), /data-template="404"|<body class="template-404"/, `${path} is themed`);
    }
    for (const path of CONTENT) {
      assert.doesNotMatch(await (await get(path)).text(), /(href="|<loc>)[^"<]*\/(cart|products|collections|account)\b/, path);
    }
    assert.equal((await post('/cart/add', { id: 'x', quantity: '1' })).status, 404);
  });

  test('off: the contact form still sends', async (t) => {
    if (!cookie) return t.skip();
    const response = await post('/contact', {
      form_type: 'contact', return_to: '/pages/contact', email: 'reader@example.test', body: 'A question for you.',
    });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/pages/contact?posted=sent');
    assert.equal((await get('/pages/contact?posted=sent')).status, 200);
  });

  test('a form of 400 KB is told it is too long, in the reader’s language', async (t) => {
    if (!cookie) return t.skip();
    const response = await fetch(`${ORIGIN}/contact`, {
      method: 'POST',
      headers: { 'accept-language': 'fr' },
      body: new URLSearchParams({ form_type: 'contact', email: 'reader@example.test', body: 'x'.repeat(400_000) }),
    });
    assert.equal(response.status, 413);
    assert.match(await response.text(), /plus long que/);
  });

  test('on: the shop is back, and turning it off again beats the page cache', async (t) => {
    if (!cookie) return t.skip();
    await setModules(true);
    for (const path of [...CONTENT, ...COMMERCE]) assert.equal((await get(path)).status, 200, path);

    await get('/products/linen-shirt');
    assert.equal((await get('/products/linen-shirt')).headers.get('x-cache'), 'hit');
    await setModules(false);
    assert.equal((await get('/products/linen-shirt')).status, 404);
  });
});
