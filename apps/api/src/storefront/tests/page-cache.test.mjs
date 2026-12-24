/**
 * Storefront · tests/page-cache.test.mjs
 * A cache that speeds a storefront up without ever serving the wrong page.
 *
 * The interesting tests here are not the hits. They are the refusals — a 404
 * kept, a signed-in page replayed to a stranger, or a nonce reused are each
 * worse than rendering 86 KB of Liquid again — and the one attack this design
 * has to withstand, which is markup trying to borrow a nonce from the cache.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  decideCacheable,
  fullCacheKey,
  substitute,
  varyKey,
} from '../../../dist/storefront/domain/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

// -------------------------------------------------------------- the rules

const conditions = (over = {}) => ({
  method: 'GET',
  status: 200,
  cacheKey: '/',
  hasSession: false,
  contentType: 'text/html; charset=utf-8',
  ...over,
});

test('an ordinary anonymous page is cacheable', () => {
  assert.equal(decideCacheable(conditions()).cacheable, true);
});

test('a page rendered for somebody signed in is never cached', () => {
  /**
   * The clause that matters most. Such a page may carry their name, their
   * orders or their cart, and caching it hands that to the next visitor on the
   * same URL.
   */
  const decision = decideCacheable(conditions({ hasSession: true }));
  assert.equal(decision.cacheable, false);
  assert.match(decision.reason, /signed-in/);
});

test('errors, redirects and non-GETs are refused', () => {
  assert.equal(decideCacheable(conditions({ status: 404 })).cacheable, false);
  assert.equal(decideCacheable(conditions({ status: 422 })).cacheable, false);
  assert.equal(decideCacheable(conditions({ status: 303 })).cacheable, false);
  assert.equal(decideCacheable(conditions({ method: 'POST' })).cacheable, false);
});

test('a render that refused caching is honoured', () => {
  // The render knows things the cache does not — it is allowed the last word.
  assert.equal(decideCacheable(conditions({ cacheKey: null })).cacheable, false);
});

test('the key separates stores and generations', () => {
  assert.notEqual(fullCacheKey('a', 0, '/'), fullCacheKey('b', 0, '/'));
  assert.notEqual(fullCacheKey('a', 0, '/'), fullCacheKey('a', 1, '/'));
  assert.notEqual(fullCacheKey('a', 0, '/'), varyKey('a', 0, '/'));
});

// ------------------------------------------------------------- the store

test('entries expire, and a hit is the most recent write', async () => {
  let clock = 1_000;
  const cache = new MemoryPageCache({ now: () => clock });
  const entry = { status: 200, headers: {}, body: 'x', noncePlaceholder: null, expiresAt: 2_000 };

  await cache.set('k', entry);
  assert.equal((await cache.get('k'))?.body, 'x');

  clock = 2_001;
  assert.equal(await cache.get('k'), null, 'expired');
  assert.equal(await cache.get('k'), null, 'and stays gone');
});

test('the cache is bounded by bytes and evicts the least recently used', async () => {
  /**
   * Bounded by bytes rather than entries because entries are pages: a thousand
   * product pages at 40 KB is forty megabytes, and an entry limit would look
   * reasonable while the process ran out of heap.
   */
  const cache = new MemoryPageCache({ maxBytes: 30, now: () => 0 });
  const page = (body) => ({ status: 200, headers: {}, body, noncePlaceholder: null, expiresAt: 1 });

  await cache.set('a', page('a'.repeat(10)));
  await cache.set('b', page('b'.repeat(10)));
  await cache.get('a'); // 'a' is now the more recently used of the two
  await cache.set('c', page('c'.repeat(10)));
  await cache.set('d', page('d'.repeat(10)));

  assert.equal(await cache.get('b'), null, 'the least recently used went first');
  assert.ok(await cache.get('a'), 'the one that was read survived');
  assert.ok(cache.stats().bytes <= 30);
});

test('a single page larger than the whole budget does not loop forever', async () => {
  const cache = new MemoryPageCache({ maxBytes: 10, now: () => 0 });
  await cache.set('big', {
    status: 200, headers: {}, body: 'x'.repeat(1000), noncePlaceholder: null, expiresAt: 1,
  });
  assert.equal(cache.stats().entries, 1);
});

test('invalidating a store moves its epoch and leaves others alone', async () => {
  const cache = new MemoryPageCache();
  assert.equal(cache.epochFor('s1'), 0);

  await cache.invalidateStore('s1');
  assert.equal(cache.epochFor('s1'), 1);
  assert.equal(cache.epochFor('s2'), 0, 'one merchant publishing does not clear another');
});

// ------------------------------------------------- through the handler

const themeFor = (section) =>
  new InMemoryThemeSource({
    'layout/theme.liquid': `<html><body>{{ content_for_layout }}</body></html>`,
    'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
    'sections/a.liquid': section,
  });

const storeWith = (theme) => ({
  storeId: 'store_1',
  theme,
  data: {
    shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD' }),
    settings: async () => ({}),
    productByHandle: async () => null, collectionByHandle: async () => null,
    pageByHandle: async () => null, blogByHandle: async () => null, articleByHandle: async () => null,
    variantsOfProduct: () => [], imagesOfProduct: () => [], productsOfCollection: () => [],
    productCountOfCollection: () => 0, image: () => null,
    redirects: async () => [], sitemapEntries: async () => [],
  },
});

const handlerFor = (section, { data, ...options } = {}) => {
  const bare = storeWith(themeFor(section));
  const store = { ...bare, data: { ...bare.data, ...data } };
  const cache = options.pageCache ?? new MemoryPageCache();
  return {
    cache,
    handler: new StorefrontHandler(
      { resolve: async (h) => (h === 'shop.test' ? store : null) },
      { pageCache: cache, ...options },
    ),
  };
};

const get = (handler, over = {}) =>
  handler.handle({ host: 'shop.test', path: '/', query: '', method: 'GET', ...over });

test('the second request is served from the cache', async () => {
  const { handler, cache } = handlerFor(`<p>hello</p>`);

  const first = await get(handler);
  assert.equal(first.headers['x-cache'], 'miss');

  const second = await get(handler);
  assert.equal(second.headers['x-cache'], 'hit');
  assert.equal(second.body, first.body, 'byte for byte, or it is not a cache');
  assert.equal(cache.stats().hits > 0, true);
});

test('a hit gets a fresh nonce, and the policy still agrees with the markup', async () => {
  /**
   * The whole reason this design exists. A cache that replayed the body would
   * serve a nonce the header no longer matches, and the page would silently
   * stop executing — which looks exactly like a broken storefront.
   */
  const { handler } = handlerFor(`{% javascript %}console.log(1){% endjavascript %}`, {
    csp: { enabled: true },
  });

  const nonceOf = (response) => {
    const header = response.headers['content-security-policy-report-only'];
    const inHeader = /'nonce-([A-Za-z0-9_-]+)'/.exec(header)?.[1];
    const inBody = /<script nonce="([A-Za-z0-9_-]+)"/.exec(response.body)?.[1];
    assert.ok(inHeader, 'the policy names a nonce');
    assert.equal(inBody, inHeader, 'and it is the one in the markup');
    return inHeader;
  };

  const first = await get(handler);
  const second = await get(handler);

  assert.equal(second.headers['x-cache'], 'hit');
  assert.notEqual(nonceOf(second), nonceOf(first), 'a nonce reused is not a nonce');

  const third = await get(handler);
  assert.notEqual(nonceOf(third), nonceOf(second));
});

test('the stored body contains no nonce at all', async () => {
  const { handler, cache } = handlerFor(`{% javascript %}x{% endjavascript %}`, {
    csp: { enabled: true },
  });

  const response = await get(handler);
  const nonce = /<script nonce="([A-Za-z0-9_-]+)"/.exec(response.body)[1];

  const stored = await cache.get(fullCacheKey('store_1', 0, '/ page'));
  assert.ok(stored, 'it was cached');
  assert.ok(!stored.body.includes(nonce), 'the nonce that went to a browser is not kept');
  assert.ok(stored.noncePlaceholder, 'a marker stands in its place');
});

test('markup cannot borrow a nonce by guessing the placeholder', async () => {
  /**
   * The attack this design has to withstand.
   *
   * With a FIXED marker, an attacker stores `<script nonce="MARKER">` in a
   * product title, waits for the page to be cached, and the cache substitutes a
   * live nonce into their script on the way out — the policy defeated using our
   * own machinery. The marker is therefore random per entry and never sent to a
   * browser, so there is nothing to write down in advance.
   *
   * Two stores' entries are compared because a marker shared across entries
   * would be observable from one and usable against the other.
   */
  const evil = `<script nonce="df-nonce-guess">stolen()</script>`;
  const { handler, cache } = handlerFor(evil, { csp: { enabled: true } });

  await get(handler);
  const hit = await get(handler);

  assert.equal(hit.headers['x-cache'], 'hit');
  const real = /'nonce-([A-Za-z0-9_-]+)'/.exec(
    hit.headers['content-security-policy-report-only'],
  )[1];
  assert.ok(
    hit.body.includes(`nonce="df-nonce-guess"`),
    'the injected attribute is served exactly as written',
  );
  assert.ok(
    !hit.body.includes(`nonce="${real}"`),
    'and it never receives the live nonce',
  );

  const stored = await cache.get(fullCacheKey('store_1', 0, '/ page'));
  assert.notEqual(stored.noncePlaceholder, 'df-nonce-guess');
  assert.ok(stored.noncePlaceholder.length > 20, 'long enough not to be guessed');
});

test('a parameter the page never reads does not split the cache', async () => {
  /**
   * Otherwise every `?utm_source=` variant is a separate entry and a campaign
   * link means the cache is never warm for anyone.
   */
  const { handler } = handlerFor(`<p>static</p>`);

  await get(handler);
  const tagged = await get(handler, { query: 'utm_source=newsletter' });

  assert.equal(tagged.headers['x-cache'], 'hit');
});

test('a parameter the page DOES read gets its own entry', async () => {
  // The other half of the same rule: without it, one visitor's `?variant` is
  // served to the next.
  const { handler } = handlerFor(`<p>{{ request.params.variant }}</p>`);

  const first = await get(handler, { query: 'variant=red' });
  assert.equal(first.headers['x-cache'], 'miss');
  assert.ok(first.body.includes('red'));

  const other = await get(handler, { query: 'variant=blue' });
  assert.equal(other.headers['x-cache'], 'miss', 'a different value is a different page');
  assert.ok(other.body.includes('blue'));

  const again = await get(handler, { query: 'variant=red' });
  assert.equal(again.headers['x-cache'], 'hit');
  assert.ok(again.body.includes('red'), 'and it is the right one');
});

test('a 404 is not kept, and says why', async () => {
  const { handler } = handlerFor(`<p>x</p>`);
  const missing = await get(handler, { path: '/nothing-here' });

  assert.equal(missing.status, 404);
  assert.match(missing.headers['x-cache'], /^bypass: status 404/);

  const again = await get(handler, { path: '/nothing-here' });
  assert.match(again.headers['x-cache'], /^bypass/, 'still not cached');
});

test('a page rendered for a signed-in visitor is not kept', async () => {
  const { handler } = handlerFor(`<p>x</p>`);
  const response = await get(handler, { hasSession: true });
  assert.match(response.headers['x-cache'], /signed-in/);
});

test('the editor preview is never served from a cache', async () => {
  /**
   * A merchant dragging a section expects to see the result. A cached preview
   * makes the editor look broken and the merchant do it again.
   */
  const { handler } = handlerFor(`<p>x</p>`);

  await get(handler);
  const preview = await get(handler, { designMode: true });
  assert.notEqual(preview.headers['x-cache'], 'hit');
});

test('publishing a theme retires the pages that were rendered from it', async () => {
  const { handler, cache } = handlerFor(`<p>x</p>`);

  await get(handler);
  assert.equal((await get(handler)).headers['x-cache'], 'hit');

  await cache.invalidateStore('store_1');
  assert.equal(
    (await get(handler)).headers['x-cache'],
    'miss',
    'a merchant who publishes must see it at once',
  );
});

test('without a cache configured, nothing changes', async () => {
  // The cache is an addition, not a dependency — every existing test renders
  // without one.
  const store = storeWith(themeFor(`<p>x</p>`));
  const handler = new StorefrontHandler({ resolve: async () => store }, {});

  const response = await get(handler);
  assert.equal(response.status, 200);
  assert.equal(response.headers['x-cache'], undefined);
});

// ------------------------------------------------------------ the primitive

test('substitution replaces every occurrence, and nothing when absent', () => {
  assert.equal(substitute('a-X-b-X', 'X', 'Y'), 'a-Y-b-Y');
  assert.equal(substitute('abc', 'X', 'Y'), 'abc');
  assert.equal(substitute('abc', '', 'Y'), 'abc', 'an empty needle is not a match');
});

// ------------------------------------------------------- one page, one URL

test('a request on a non-primary host redirects to the primary', async () => {
  /**
   * Two hostnames serving identical pages split the search ranking between
   * them, which costs the merchant the traffic they connected a domain to get.
   */
  const store = { ...storeWith(themeFor(`<p>x</p>`)), primaryHost: 'acme-brand.co' };
  const handler = new StorefrontHandler({ resolve: async () => store }, {});

  const response = await handler.handle({
    host: 'demo.stores.deservefirst.example', path: '/products/hat', query: 'variant=red', method: 'GET',
  });

  assert.equal(response.status, 301);
  assert.equal(response.headers.location, 'https://acme-brand.co/products/hat?variant=red');
  assert.equal(response.body, '', 'nothing was rendered — a discarded page is 86 KB nobody reads');
});

test('a POST to an alias keeps its method and body', async () => {
  // A 301 would turn a form submission into a GET and lose what the customer
  // typed; 308 is the one that preserves both.
  const store = { ...storeWith(themeFor(`<p>x</p>`)), primaryHost: 'acme-brand.co' };
  const handler = new StorefrontHandler({ resolve: async () => store }, {});

  const response = await handler.handle({
    host: 'demo.stores.deservefirst.example', path: '/contact', query: '', method: 'POST',
  });

  assert.equal(response.status, 308);
});

test('the primary host itself is served, not redirected', async () => {
  const store = { ...storeWith(themeFor(`<p>x</p>`)), primaryHost: 'shop.test' };
  const handler = new StorefrontHandler({ resolve: async () => store }, {});

  const response = await handler.handle({ host: 'shop.test', path: '/', query: '', method: 'GET' });
  assert.equal(response.status, 200);
});

test('a store with no primary is never redirected', async () => {
  // Every store starts here, and a redirect loop on day one would be fatal.
  const store = storeWith(themeFor(`<p>x</p>`));
  const handler = new StorefrontHandler({ resolve: async () => store }, {});

  const response = await handler.handle({ host: 'shop.test', path: '/', query: '', method: 'GET' });
  assert.equal(response.status, 200);
});

test('the redirect is not cached under the alias', async () => {
  /**
   * A redirect cached against a store's page key would be replayed to the
   * primary host too, and every request would bounce forever.
   */
  const store = { ...storeWith(themeFor(`<p>x</p>`)), primaryHost: 'acme-brand.co' };
  const handler = new StorefrontHandler({ resolve: async () => store }, { pageCache: new MemoryPageCache() });

  const response = await handler.handle({ host: 'other.test', path: '/', query: '', method: 'GET' });
  assert.equal(response.cacheKey, null);
});

// -------------------------------------- a parameter asked for but absent

test('asking for a parameter is a dependency even when the URL lacks it', async () => {
  /**
   * The bug this pins, and it served the wrong page to real visitors.
   *
   * The proxy used to record a read only when the URL actually carried the key,
   * reasoning that an absent key cannot vary the page. True of a key computed
   * per request; false once the cache LEARNS the list from one render and
   * reuses it. The first request to `/` carried no `page`, so the vary list for
   * that path became empty — and every `/?page=2` after it was served the
   * cached copy of page one.
   */
  const { handler } = handlerFor(`<p>page {{ request.params.page }}</p>`);

  const first = await get(handler);
  assert.equal(first.headers['x-cache'], 'miss');
  assert.deepEqual(first.cacheVary, ['page'], 'the render asked for it, so it varies on it');

  const second = await get(handler, { query: 'page=2' });
  assert.equal(second.headers['x-cache'], 'miss', 'a different page is a different entry');
  assert.ok(second.body.includes('page 2'), second.body);

  const again = await get(handler, { query: 'page=2' });
  assert.equal(again.headers['x-cache'], 'hit');
  assert.ok(again.body.includes('page 2'));
});

test('a parameter nothing asks for still does not split the cache', async () => {
  // The other half. Recording every key would make every campaign link a
  // separate entry, which is what the read-key design exists to avoid.
  const { handler } = handlerFor(`<p>static</p>`);

  await get(handler);
  const tagged = await get(handler, { query: 'utm_source=newsletter' });
  assert.equal(tagged.headers['x-cache'], 'hit');
});

/** What a reader gets, and whether it was kept. */
const read = async (handler, query) => {
  const { headers, body } = await get(handler, { query });
  return `${headers['x-cache'].split(':')[0]} ${/<p>(.*)<\/p>/.exec(body)[1]}`;
};

test('a name asked for counts also when it was not given, however it is asked', async () => {
  for (const ask of [
    '{{ request.params.q }}', "{{ request.params['q'] }}", '{% assign k = "q" %}{{ request.params[k] }}',
    '{% assign all = request.params %}{{ all.q }}', '{% if request.params.q %}{{ request.params.q }}{% endif %}',
  ]) {
    const { handler } = handlerFor(`<p>${ask}</p>`);
    assert.deepEqual(
      [await read(handler, ''), await read(handler, 'q=one'), await read(handler, 'q=two'), await read(handler, 'utm_source=x'), await read(handler, 'q=one&utm_source=x')],
      ['miss ', 'miss one', 'miss two', 'hit ', 'hit one'], ask);
    const { handler: other } = handlerFor(`<p>${ask}</p>`);
    assert.deepEqual([await read(other, 'q=one'), await read(other, '')], ['miss one', 'miss '], ask);
  }
  // Names the engine also asks of its own accord.
  const { handler } = handlerFor('<p>{{ request.params.size }}</p>');
  assert.deepEqual([await read(handler, ''), await read(handler, 'size=L')], ['miss ', 'miss L']);
});

test('a name asked for only beside another is not forgotten', async () => {
  const { handler } = handlerFor('<p>{% if request.params.a %}{{ request.params.b }}{% endif %}</p>');
  assert.deepEqual(
    [await read(handler, 'a=1'), await read(handler, ''), await read(handler, 'a=1&b=x'), await read(handler, 'a=1&b=x'), await read(handler, 'a=1')],
    ['miss ', 'miss ', 'miss x', 'hit x', 'hit ']);
});

test('nor when the list of names is lost while the page stays', async () => {
  // Read before the page on every hit, the list is the older of the two and is evicted first.
  const { handler, cache } = handlerFor('<p>{% if request.params.a %}{{ request.params.b }}{% endif %}</p>');
  assert.equal(await read(handler, 'a=1'), 'miss ');
  await cache.set(varyKey('store_1', 0, '/'), { status: 200, headers: {}, body: '[]', noncePlaceholder: null, expiresAt: 0 });
  assert.equal(await read(handler, ''), 'miss ');
  assert.equal(await read(handler, 'a=1&b=x'), 'miss x');
  assert.equal(await read(handler, 'a=1&b=x'), 'hit x');
});

test('the whole address in a page keeps it for its own reader', async () => {
  for (const ask of ['{{ request.url }}', '{{ request.query_string }}', '{{ request | json }}', '{% assign all = request %}{{ all.url | upcase }}']) {
    const { handler, cache } = handlerFor(`<p>${ask}</p>`);
    for (const query of ['', 'mine=FIRST', 'x=SECOND', '']) {
      const said = await read(handler, query);
      assert.match(said, /^bypass /, ask);
      assert.equal(said.toUpperCase().includes('FIRST'), query === 'mine=FIRST', ask);
    }
    assert.equal(cache.stats().entries, 0);
  }
});

test('a page that lists what it was sent, or was sent too much, is not kept', async () => {
  const { handler, cache } = handlerFor('<p>{% for param in request.params %}{{ param[0] }}={{ param[1] }};{% endfor %}</p>');
  assert.equal(await read(handler, ''), 'bypass ');
  for (let n = 0; n < 50; n++) assert.equal(await read(handler, `k${n}=v`), `bypass k${n}=v;`);
  assert.equal(cache.stats().entries, 0);

  const { handler: one } = handlerFor('<p>{{ request.params.q }}</p>');
  const many = Array.from({ length: 30 }, (_, n) => `k${n}=v`).join('&');
  assert.equal(await read(one, `${many}&q=hi`), 'bypass ', 'the last one was cut');
  assert.equal(await read(one, 'q=hi'), 'miss hi');
});

test('names made from the address do not fill the cache', async () => {
  const { handler, cache } = handlerFor('<p>{% assign name = request.params.name %}{{ request.params[name] }}</p>');
  for (let n = 0; n < 200; n++) assert.equal(await read(handler, `name=k${n}&k${n}=v${n}`), `miss v${n}`);
  assert.ok(cache.stats().entries <= 66, String(cache.stats().entries));
  assert.equal(await read(handler, 'name=k199&k199=other'), 'miss other');
});

test('a home page that draws a collection is kept by its filters and its order', async () => {
  const data = {
    productByHandle: () => ({ id: 'p', handle: 'p', title: 'P' }),
    collectionsOfProduct: () => [{ id: 'c', handle: 'c', title: 'C' }],
    facetsOfCollection: () => [{ param: 'filter.p.vendor', label: 'Vendor', type: 'list', values: [{ param: 'filter.p.vendor', value: 'A', label: 'A', count: 1, active: false }] }],
  };
  const drawn = (what) => `<p>{% for shown in all_products['p'].collections %}${what}{% endfor %}</p>`;
  const narrowed = 'filter.p.vendor=PLANTED&sort_by=title-ascending';

  const links = handlerFor(drawn('{% for filter in shown.filters %}{{ filter.values[0].url_to_add }}{% endfor %}'), { data }).handler;
  assert.match(await read(links, narrowed), /^miss .*PLANTED.*title-ascending/);
  assert.match(await read(links, ''), /^miss \/[?]filter.p.vendor=A$/);
  assert.match(await read(links, 'utm_source=a'), /^hit \/[?]filter.p.vendor=A$/);

  // The order alone: a filter then makes no page of its own.
  for (const order of ['{{ shown.sort_by }}', '{% for option in shown.sort_options %}{% if option.active %}{{ option.value }}{% endif %}{% endfor %}']) {
    const { handler } = handlerFor(drawn(order), { data });
    assert.equal(await read(handler, narrowed), 'miss title-ascending');
    const usual = await read(handler, '');
    assert.match(usual, /^miss (?!title-ascending)/);
    assert.equal(await read(handler, 'filter.p.vendor=B'), usual.replace('miss', 'hit'));
  }
});
