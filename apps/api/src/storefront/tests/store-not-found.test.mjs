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
