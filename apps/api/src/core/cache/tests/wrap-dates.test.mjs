/**
 * Core · cache/tests/wrap-dates.test.mjs
 * wrap stores JSON. JSON.stringify turns a Date into an ISO string, and
 * JSON.parse leaves it a string — so the miss returns a Date and the hit
 * returns a string whose `.getTime()` throws. A cached session cannot survive
 * that. Dates have to round-trip as Dates; ISO-looking strings must not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { CacheService, MemoryCacheStore } from '../../../../dist/core/cache/cache.service.js';

const EXPIRES = new Date('2026-12-23T12:00:00.000Z');
const CREATED = new Date('2026-01-01T00:00:00.000Z');

test('a cache hit returns Date fields as Dates, including nested and array values', async () => {
  const store = new MemoryCacheStore();
  const cache = new CacheService(store);

  const first = await cache.wrap('session:1', { ttlSeconds: 60, tags: ['session'] }, async () => ({
    id: 's1',
    expiresAt: EXPIRES,
    createdAt: CREATED,
    nested: { lastSeenAt: CREATED },
    stamps: [EXPIRES],
    revokedAt: null,
  }));

  assert.equal(first.expiresAt instanceof Date, true);
  assert.equal(first.expiresAt.getTime(), EXPIRES.getTime());

  const second = await cache.wrap('session:1', { ttlSeconds: 60, tags: ['session'] }, async () => {
    throw new Error('the second wrap must hit the cache');
  });

  assert.equal(second.expiresAt instanceof Date, true, 'expiresAt must still be a Date on a hit');
  assert.equal(second.expiresAt.getTime(), EXPIRES.getTime());
  assert.equal(second.createdAt instanceof Date, true);
  assert.equal(second.nested.lastSeenAt instanceof Date, true);
  assert.equal(second.nested.lastSeenAt.toISOString(), CREATED.toISOString());
  assert.equal(second.stamps[0] instanceof Date, true);
  assert.equal(second.stamps[0].toISOString(), EXPIRES.toISOString());
  assert.equal(second.revokedAt, null);
});

test('a top-level Date survives the wrap round-trip', async () => {
  const cache = new CacheService(new MemoryCacheStore());

  const first = await cache.wrap('when', { ttlSeconds: 60, tags: ['t'] }, async () => EXPIRES);
  const second = await cache.wrap('when', { ttlSeconds: 60, tags: ['t'] }, async () => {
    throw new Error('the second wrap must hit the cache');
  });

  assert.equal(first instanceof Date, true);
  assert.equal(second instanceof Date, true);
  assert.equal(second.toISOString(), EXPIRES.toISOString());
});

test('an ISO-looking string stays a string across the wrap round-trip', async () => {
  const cache = new CacheService(new MemoryCacheStore());
  const iso = '2026-12-23T12:00:00.000Z';

  await cache.wrap('handle', { ttlSeconds: 60, tags: ['t'] }, async () => ({ handle: iso }));
  const hit = await cache.wrap('handle', { ttlSeconds: 60, tags: ['t'] }, async () => {
    throw new Error('the second wrap must hit the cache');
  });

  assert.equal(typeof hit.handle, 'string');
  assert.equal(hit.handle, iso);
});
