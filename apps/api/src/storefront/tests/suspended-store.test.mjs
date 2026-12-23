/**
 * Storefront · tests/suspended-store.test.mjs
 * A suspended store's address, and how soon "suspended" is true there.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { SqlStoreResolver } from '../../../dist/storefront/infrastructure/index.js';

test('every path of a suspended store is a temporary, uncached 503', async () => {
  const handler = new StorefrontHandler({
    // Nothing else on the store is defined: touching its theme or data throws.
    resolve: async () => ({ storeId: 's', suspended: true, closed: true }),
  });
  for (const path of ['/', '/robots.txt', '/sitemap.xml', '/products/x', '/password']) {
    const page = await handler.handle({ host: 'a.test', path, query: '', method: 'GET' });
    assert.equal(page.status, 503, path);
    assert.equal(page.headers['cache-control'], 'no-store', path);
    assert.ok(Number(page.headers['retry-after']) > 0, path);
  }
});

test('suspended is the answer even where the online store is off as well', async () => {
  const answer = async (store) =>
    (await new StorefrontHandler({ resolve: async () => ({ storeId: 's', ...store }) }, {
      isOpen: async () => false,
    }).handle({ host: 'a.test', path: '/', query: '', method: 'GET' })).body;
  const both = await answer({ suspended: true });
  assert.notEqual(both, await answer({}));
  assert.equal(both, await answer({ suspended: true }));
});

test('a lookup already running when a store is suspended does not cache the old answer', async () => {
  const resolver = new SqlStoreResolver({}, { storefrontHost: 'test' });
  let status = 'active';
  let release;
  const held = new Promise((resolve) => (release = resolve));
  let lookups = 0;
  resolver.lookup = async () => {
    lookups += 1;
    const seen = { storeId: 's', suspended: status === 'paused' };
    if (lookups === 1) await held;
    return seen;
  };

  const early = resolver.resolve('a.test');
  status = 'paused';
  resolver.forgetStore('s');
  release();
  await early;

  assert.equal((await resolver.resolve('a.test')).suspended, true);
  await resolver.resolve('a.test');
  assert.equal(lookups, 2, 'and the new answer is cached as usual');
});
