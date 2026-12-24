/**
 * Storefront · tests/page-cache-schedule.test.mjs
 * A kept page ends when the next scheduled post is due, not up to a minute later.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><body>{{ content_for_layout }}</body></html>',
  'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
  'sections/a.liquid': '<p>page</p>',
});

/** A store whose next post is due `nextVisibleAt` says when. */
function shop(nextVisibleAt) {
  const data = {
    shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD' }),
    settings: async () => ({}),
    image: () => null,
    redirects: async () => [],
    sitemapEntries: async () => [],
    draftRequest: async () => ({ items: [], currency: 'USD' }),
    ...(nextVisibleAt ? { nextVisibleAt } : {}),
  };
  const store = { storeId: 'store_1', theme, data };
  const handler = new StorefrontHandler({ resolve: async () => store }, { pageCache: new MemoryPageCache() });
  return () => handler.handle({ method: 'GET', host: 'shop.test', path: '/', query: new URLSearchParams() });
}
const shared = (response) => Number(/s-maxage=(\d+)/.exec(response.headers['cache-control'])?.[1]);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test('a page kept while a post is due ends when the post is due', async () => {
  const due = Date.now() + 1500;
  let asked = 0;
  const get = shop(async () => ((asked += 1), due > Date.now() ? new Date(due) : null));

  const first = await get();
  assert.equal(first.headers['x-cache'], 'miss');
  assert.ok(shared(first) <= 1, `a cache in front may not keep it longer: ${first.headers['cache-control']}`);
  assert.equal((await get()).headers['x-cache'], 'hit');
  assert.equal(asked, 1, 'one question for all the pages');

  await wait(due - Date.now() + 20);
  const after = await get();
  assert.equal(after.headers['x-cache'], 'miss');
  assert.ok(shared(after) > 1, 'and nothing else is due');
  assert.equal(asked, 2);
});

test('a post due next week, or a store that cannot say, changes nothing', async () => {
  const week = shop(async () => new Date(Date.now() + 7 * 86_400_000));
  const silent = shop();
  const [one, two] = [await week(), await silent()];
  assert.equal(one.headers['x-cache'], 'miss');
  assert.equal(one.headers['cache-control'], two.headers['cache-control']);
  assert.equal((await week()).headers['x-cache'], 'hit');
});
