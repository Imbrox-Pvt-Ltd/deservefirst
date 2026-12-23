/**
 * Core · cache/tests/wrap-invalidation.test.mjs
 * Tag invalidation has to survive a fill that is already in flight. A wrap that
 * missed, computed, and then stored after `invalidateTags` put the pre-write
 * value back — so the next request was served the data the write had just
 * busted. Concurrent misses also recomputed once per caller, which is how a
 * hot key turns one expiry into a pile of identical primary-DB reads.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CacheService, MemoryCacheStore } from '../../../../dist/core/cache/cache.service.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a fill that finishes after invalidation does not store the pre-write value', async () => {
  const cache = new CacheService(new MemoryCacheStore());
  let version = 1;

  const inflight = cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, async () => {
    const seen = version;
    await sleep(40);
    return { version: seen };
  });

  await sleep(10);
  version = 2;
  await cache.invalidateTags(['t']);
  const first = await inflight;

  let recomputed = 0;
  const second = await cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, async () => {
    recomputed += 1;
    return { version };
  });

  assert.deepEqual(first, { version: 1 });
  assert.equal(recomputed, 1, 'the request after invalidation must miss and recompute');
  assert.deepEqual(second, { version: 2 });
});

test('concurrent misses for the same key compute once', async () => {
  const cache = new CacheService(new MemoryCacheStore());
  let computed = 0;
  const compute = async () => {
    computed += 1;
    await sleep(30);
    return { n: computed };
  };

  const results = await Promise.all(
    Array.from({ length: 8 }, () => cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, compute)),
  );

  assert.equal(computed, 1);
  for (const result of results) assert.deepEqual(result, { n: 1 });
});

test('forget during a fill does not restore the forgotten key', async () => {
  const cache = new CacheService(new MemoryCacheStore());
  const inflight = cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, async () => {
    await sleep(40);
    return 'stale';
  });

  await sleep(10);
  await cache.forget(['k']);
  await inflight;

  let recomputed = 0;
  const next = await cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, async () => {
    recomputed += 1;
    return 'fresh';
  });

  assert.equal(recomputed, 1);
  assert.equal(next, 'fresh');
});

test('a sequential hit still skips compute after the fill lands', async () => {
  const cache = new CacheService(new MemoryCacheStore());
  let computed = 0;
  const compute = async () => {
    computed += 1;
    return { value: 42 };
  };

  await cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, compute);
  const second = await cache.wrap('k', { ttlSeconds: 60, tags: ['t'] }, compute);
  assert.equal(computed, 1);
  assert.deepEqual(second, { value: 42 });
});
