/**
 * Auth · tests/partner-search.test.mjs
 * What the partner top bar finds, and what it refuses to pretend to find.
 *
 * The box was wired to `() => {}` for several batches — a full-width control
 * that did nothing when typed into — and was then removed rather than left
 * lying, which is why `parity:visual` has carried B10-004 ever since. It only
 * comes back because there is something real to ask.
 *
 * The behaviours worth pinning are the ones that make a search box trustworthy:
 * a term too short is not a search, one source failing does not lose the
 * others, and nothing is invented when there is no match.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MIN_SEARCH_LENGTH,
  PartnerSearchService,
} from '../../../dist/auth/application/partner-search.js';

const urls = {
  store: (partnerId, id) => `/dashboard/${partnerId}/stores#${id}`,
  app: (partnerId, id) => `/dashboard/${partnerId}/apps/${id}`,
  catalog: (partnerId, id) => `/dashboard/${partnerId}/catalogs/${id}`,
};

const serviceWith = (over = {}) =>
  new PartnerSearchService({
    stores: async () => [{ id: 's1', handle: 'acme-us', name: 'Acme US' }],
    apps: async () => [{ id: 'a1', name: 'Shipping Radar', handle: 'shipping-radar' }],
    catalogs: async () => [{ id: 'c1', name: 'Autumn 2026', handle: 'autumn-2026' }],
    urls,
    ...over,
  });

test('a term shorter than the minimum is not a search', async () => {
  /**
   * One character matches most of everything — the whole list with extra steps.
   * `tooShort` is reported so the screen can say "keep typing" rather than
   * "nothing found", which are different answers.
   */
  const result = await serviceWith().search('p1', 'a');
  assert.equal(result.tooShort, true);
  assert.deepEqual(result.hits, []);
  assert.equal(MIN_SEARCH_LENGTH, 2);
});

test('an empty box is not an error either', async () => {
  const result = await serviceWith().search('p1', '   ');
  assert.equal(result.tooShort, true);
  assert.equal(result.hits.length, 0);
});

test('it finds across all three kinds', async () => {
  const service = serviceWith();
  assert.equal((await service.search('p1', 'acme')).hits[0].kind, 'store');
  assert.equal((await service.search('p1', 'radar')).hits[0].kind, 'app');
  assert.equal((await service.search('p1', 'autumn')).hits[0].kind, 'catalog');
});

test('handles match as well as names', async () => {
  // An operator who knows a store by its handle should not have to remember
  // what somebody called it.
  const hits = (await serviceWith().search('p1', 'acme-us')).hits;
  assert.equal(hits.length, 1);
  assert.equal(hits[0].detail, 'acme-us');
});

test('matching is case-insensitive', async () => {
  assert.equal((await serviceWith().search('p1', 'SHIPPING')).hits.length, 1);
});

test('no match invents nothing', async () => {
  const result = await serviceWith().search('p1', 'zzzz');
  assert.equal(result.tooShort, false);
  assert.deepEqual(result.hits, []);
});

test('one source failing does not lose the others', async () => {
  /**
   * A partner whose catalogs module is off should still find their stores.
   * Failing the whole search because one source is unavailable turns a degraded
   * feature into a broken one.
   */
  const service = serviceWith({
    catalogs: async () => {
      throw new Error('catalogs module is off');
    },
  });

  const result = await service.search('p1', 'acme');
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].kind, 'store');
});

test('each kind is capped, so one big list cannot bury the others', async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({
    id: `a${index}`,
    name: `Radar ${index}`,
    handle: `radar-${index}`,
  }));
  const hits = (await serviceWith({ apps: async () => many }).search('p1', 'radar')).hits;
  assert.equal(hits.length, 5, 'five apps, not twelve');
});

test('a hit carries the URL its own screen builds', async () => {
  // The service never assembles a path itself — the builders come in, so a
  // moved route cannot leave the search pointing at the old one.
  const hits = (await serviceWith().search('p1', 'radar')).hits;
  assert.equal(hits[0].url, '/dashboard/p1/apps/a1');
});
