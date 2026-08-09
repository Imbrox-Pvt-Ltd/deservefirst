/**
 * Core · tests/store-header.test.mjs
 * The header that was believed, then ignored, and is now refused.
 *
 * `X-Store-Id` chose the store until authority moved into the session (§5.6).
 * After that it was accepted and ignored, which is the worst of the three: a
 * caller naming store B was served store A, with a 2xx and a body describing
 * the row it had just written to the wrong place. Batch 10 lost a verification
 * pass to exactly that — a redirect "created on the demo store" that landed in
 * the seed store and reported success.
 *
 * The three nulls below are the ones that matter. Each is a real request shape
 * that must keep working, and a guard that refused any of them would break a
 * flow that never had this problem.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { storeHeaderRefusal } from '../../../dist/core/http/store-header.js';

test('a header naming another store is refused', () => {
  const refusal = storeHeaderRefusal({
    claimed: 'store_sf_demo',
    sessionStoreId: 'seed-store-us',
  });

  assert.ok(refusal, 'the mismatch must be refused, not silently corrected');
  assert.equal(refusal.claimed, 'store_sf_demo');
  assert.equal(refusal.sessionStoreId, 'seed-store-us');
  // The way out has to be in the message; a 409 with no next step is a dead end.
  assert.match(refusal.detail, /switch-store/);
});

test('a header that agrees with the session is fine', () => {
  // This is what the admin sends on every request.
  assert.equal(
    storeHeaderRefusal({ claimed: 'seed-store-us', sessionStoreId: 'seed-store-us' }),
    null,
  );
});

test('no header at all is fine', () => {
  assert.equal(storeHeaderRefusal({ claimed: null, sessionStoreId: 'seed-store-us' }), null);
  assert.equal(storeHeaderRefusal({ claimed: '', sessionStoreId: 'seed-store-us' }), null);
  assert.equal(storeHeaderRefusal({ claimed: '   ', sessionStoreId: 'seed-store-us' }), null);
});

test('a caller with no store scope is left alone', () => {
  /**
   * Sign-in, the operator surface and app tokens each resolve their own scope,
   * and a header on those has nothing to disagree with. Refusing here would
   * turn a stray header into a broken login.
   */
  assert.equal(storeHeaderRefusal({ claimed: 'anything', sessionStoreId: null }), null);
});

test('the storefront is never judged by an admin session', () => {
  // A storefront request is resolved by Host and carries no admin scope; a
  // shopper's browser sending a stale header must not 409 the shop.
  assert.equal(
    storeHeaderRefusal({
      claimed: 'store_sf_demo',
      sessionStoreId: 'seed-store-us',
      isStorefront: true,
    }),
    null,
  );
});

test('surrounding whitespace does not smuggle a mismatch past the check', () => {
  // `" seed-store-us "` is the same store; `"seed-store-us "` reaching a
  // comparison as a different string is how a guard gets bypassed by accident.
  assert.equal(
    storeHeaderRefusal({ claimed: '  seed-store-us  ', sessionStoreId: 'seed-store-us' }),
    null,
  );
});
