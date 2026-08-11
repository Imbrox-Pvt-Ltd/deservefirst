/**
 * Storefront · tests/stale-redirects.test.mjs
 * Which redirects lead nowhere, and — more importantly — which are left alone.
 *
 * **B41-003 / B40-006.** This gap was filed twice and framed wrongly both
 * times, including by me. It asked for write-time validation of redirect
 * targets; Batch 41 measured that and found it structurally incapable of
 * catching the case that prompted it, because a redirect is written on a rename
 * and its target therefore resolves at the moment it is created. The demo's
 * `/products/paper-notebook → /products/paper-notebook-a5` broke later, when
 * the target was drafted.
 *
 * Batch 41 then declined to build the detection on the grounds that there was
 * no merchant surface to report on. **That was wrong** — the redirects screen
 * has existed since the module was written. The report lives there now.
 *
 * The tests that matter are the ones about NOT reporting. A check that flags
 * `/search`, `/cart` or a theme-served path teaches a merchant to ignore the
 * whole column, at which point the real finding is invisible again — which is
 * the failure this whole line of work keeps circling.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { redirectTargetOf } from '../../../dist/storefront/domain/index.js';
import { RedirectService } from '../../../dist/storefront/application/redirect-service.js';

test('a target naming a record says which record', () => {
  assert.deepEqual(redirectTargetOf('/products/paper-notebook-a5'), {
    kind: 'product',
    handle: 'paper-notebook-a5',
  });
  assert.deepEqual(redirectTargetOf('/collections/linen'), { kind: 'collection', handle: 'linen' });
  assert.deepEqual(redirectTargetOf('/pages/about'), { kind: 'page', handle: 'about' });
  assert.deepEqual(redirectTargetOf('/blogs/news'), { kind: 'blog', handle: 'news' });
  assert.deepEqual(redirectTargetOf('/blogs/news/caring-for-linen'), {
    kind: 'article',
    blogHandle: 'news',
    handle: 'caring-for-linen',
  });
});

test('a query string is not part of what a target resolves to', () => {
  /** `?variant=` on a product link is normal and says nothing about the product. */
  assert.deepEqual(redirectTargetOf('/products/linen-shirt?variant=7'), {
    kind: 'product',
    handle: 'linen-shirt',
  });
});

test('paths that always answer are not checked', () => {
  /**
   * The home page, search, the cart, and anything the router does not
   * recognise — a theme-served `/tools`, say. None of these name a record, so
   * "I cannot find it" would mean "I did not look", and reporting that as a
   * broken link is how a column becomes noise.
   */
  for (const path of ['/', '/search?q=linen', '/cart', '/tools', '/account']) {
    assert.equal(redirectTargetOf(path).kind, 'unverifiable', path);
  }
});

test('a target on another site is named as unverifiable, not as broken', () => {
  /**
   * `assertRedirectValid` refuses these at creation, so one in the table
   * predates that rule. It still is not this platform's to declare broken.
   */
  assert.equal(redirectTargetOf('https://example.com/x').kind, 'unverifiable');
  assert.equal(redirectTargetOf('//example.com/x').kind, 'unverifiable');
});

test('a policy is unverifiable rather than a missing page', () => {
  /**
   * A policy renders through the page template but is not a page record, so
   * the page lookup would answer null and the report would call a working link
   * broken.
   */
  assert.equal(redirectTargetOf('/policies/refund-policy').kind, 'unverifiable');
});

/** A repository holding the rules, and a store holding nothing. */
const repository = (rules) => ({ list: async () => rules });

const emptyStore = {
  productByHandle: async () => null,
  collectionByHandle: async () => null,
  pageByHandle: async () => null,
  blogByHandle: async () => null,
  articleByHandle: async () => null,
};

test('the report names the rule, the target and the reason', async () => {
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/products/paper-notebook', to: '/products/paper-notebook-a5' }]),
    undefined,
    emptyStore,
  );

  const [finding, ...rest] = await service.stale();

  assert.equal(rest.length, 0);
  assert.equal(finding.from, '/products/paper-notebook');
  assert.equal(finding.to, '/products/paper-notebook-a5');
  assert.match(finding.reason, /No published product/);
});

test('a rule whose target resolves is not reported', async () => {
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/products/old-shirt', to: '/products/linen-shirt' }]),
    undefined,
    { ...emptyStore, productByHandle: async () => ({ id: 'prd_1' }) },
  );

  assert.deepEqual(await service.stale(), []);
});

test('a service with no way to look anything up reports nothing', async () => {
  /**
   * Deliberately NOT the B42-002 shape. That rule is about a WRITER reporting a
   * save it did not make; this is a reader, and "no lookup, no finding" is a
   * true answer rather than a claim about something that did not happen.
   */
  const service = new RedirectService(
    repository([{ id: 'r1', from: '/a', to: '/products/gone' }]),
  );

  assert.deepEqual(await service.stale(), []);
});
