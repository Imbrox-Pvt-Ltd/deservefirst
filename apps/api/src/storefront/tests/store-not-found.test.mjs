/**
 * Storefront · tests/store-not-found.test.mjs
 * What a visitor is told when there is nothing to serve.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { renderStoreNotFoundPage } from '../../../dist/storefront/application/platform-page.js';

test('an address nobody owns says so', () => {
  const html = renderStoreNotFoundPage({ host: 'nobody.example', reason: 'unknown' });
  assert.match(html, /no store at this address/i);
  assert.match(html, /nobody\.example/);
});

test('a store with no theme is told apart from one that does not exist', () => {
  /**
   * Almost always the merchant who has just created it, clicking "View store".
   * Telling them there is no store at their own address is both wrong and
   * alarming, and sends them looking for a problem that is not there.
   */
  const html = renderStoreNotFoundPage({ host: 'mine.example', reason: 'no-theme' });
  assert.match(html, /no theme yet/i);
  assert.ok(!/no store at this address/i.test(html));
  assert.match(html, /Online Store/, 'it must say where to fix it');
});

test('the default is the safe one', () => {
  // A caller that cannot tell must not accidentally claim a store exists.
  assert.match(renderStoreNotFoundPage({ host: 'x.example' }), /no store at this address/i);
  assert.match(renderStoreNotFoundPage(), /no store at this address/i);
});

test('the host is escaped, since it comes from a header', () => {
  const html = renderStoreNotFoundPage({ host: '<script>alert(1)</script>' });
  assert.ok(!html.includes('<script>alert(1)</script>'));
});

test('neither page invites a crawler', () => {
  for (const reason of ['unknown', 'no-theme']) {
    assert.match(renderStoreNotFoundPage({ reason }), /noindex, nofollow/);
  }
});

// ------------------------------------------- and how a visitor actually gets there

/**
 * Every test above renders the page directly. None of them walk the route that
 * reaches it, and that is exactly where it was broken: `resolve` ran inside a
 * platform context and the `explain` call in the 404 branch did not, so the
 * query guard refused it and this carefully-built page became a JSON 500 — for
 * every hostname that is not a platform subdomain, which is every mistyped or
 * parked custom domain pointed at the platform.
 *
 * A renderer test cannot fail on that. Only asking the handler can.
 */

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { getRequestContext } from '../../../dist/core/tenant-context/index.js';

test('a visitor at an unknown address is SERVED the page, not a 500', async () => {
  /**
   * The double asks the REAL context, not a flag this test sets.
   *
   * That is the whole difference between a test that would have caught this and
   * one that would not: the query guard exempts a statement when the caller has
   * established a platform-scoped context, so the only honest assertion is that
   * one is in force by the time `explain` runs.
   */
  let seenContext;
  const handler = new StorefrontHandler(
    {
      resolve: async () => null,
      explain: async () => {
        seenContext = getRequestContext();
        return 'unknown';
      },
    },
    {},
  );

  const response = await handler.handle({
    host: 'nobody.example.test',
    path: '/',
    query: '',
    method: 'GET',
  });

  assert.ok(seenContext, 'the 404 branch must ask inside a context, not outside every context');
  assert.equal(seenContext.accessType, 'platform', '"which store owns this host" is a cross-store question');
  assert.equal(seenContext.storeId, null, 'and it cannot be scoped to a store nobody has identified yet');

  assert.equal(response.status, 404, 'an unknown host is a 404, never a 500');
  assert.match(response.body, /no store at this address/i);
  assert.equal(response.headers['x-robots-tag'], 'noindex, nofollow');
});

test('the operator’s own addresses are shown, and an example is never one of them', () => {
  const names = ['DF_PUBLIC_SITE_URL', 'DF_SUPPORT_EMAIL'];
  const before = names.map((name) => process.env[name]);
  try {
    for (const name of names) delete process.env[name];
    for (const reason of ['unknown', 'no-theme', 'suspended', 'unavailable']) {
      const html = renderStoreNotFoundPage({ reason });
      assert.doesNotMatch(html, /href=|mailto:|\.example/, reason);
    }
    process.env.DF_PUBLIC_SITE_URL = 'https://notes.test';
    process.env.DF_SUPPORT_EMAIL = 'help@notes.test';
    const html = renderStoreNotFoundPage({ reason: 'unknown', locale: 'fr' });
    assert.match(html, /href="https:\/\/notes\.test"/);
    assert.match(html, /mailto:help@notes\.test/);
    assert.doesNotMatch(html, /\/start/, 'no page is promised that nobody made');
  } finally {
    names.forEach((name, at) => (before[at] === undefined ? delete process.env[name] : (process.env[name] = before[at])));
  }
});
