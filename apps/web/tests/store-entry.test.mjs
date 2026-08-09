/**
 * Web · tests/store-entry.test.mjs
 * The rule that stops one store's chrome rendering over another store's data.
 *
 * B17-005: the store switcher rewrote the URL and nothing else. The address bar
 * and the rail said Acme India; the session was still scoped to Acme US; the
 * list underneath was captioned "12 products" and contained US rows. Every
 * permission check passed, because the merchant was a member of both stores —
 * nothing leaked to anybody not entitled to it. What was wrong was the LABEL,
 * and a label is what somebody acts on when they decide what to reprice.
 *
 * These pin the decision rather than the redirect, because the decision is the
 * part with a rule in it. The last two are the ones that would catch a
 * well-meant "improvement": a return path is only carried when it belongs to
 * the store being entered, or the merchant is walked straight back into the
 * mismatch they were sent away to resolve.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { storeEntryDecision } from '../lib/store-entry.ts';

const base = { storeId: 'seed-store-in', handle: 'acme-in' };

test('the session is scoped to the store in the URL — render', () => {
  const decision = storeEntryDecision({ ...base, sessionStoreId: 'seed-store-in' });
  assert.equal(decision.kind, 'render');
});

test('the session is scoped to a DIFFERENT store — never render', () => {
  const decision = storeEntryDecision({
    ...base,
    sessionStoreId: 'seed-store-us',
    path: '/store/acme-in/products',
  });

  assert.equal(decision.kind, 'enter', 'rendering here is India chrome over US rows');
  assert.equal(decision.url, '/enter/acme-in?returnPath=%2Fstore%2Facme-in%2Fproducts');
});

test('the session is scoped to no store at all — also through the door', () => {
  /**
   * The other half of the same bug. An unscoped session renders a full admin in
   * which every screen asks the API without a store and reports itself broken —
   * which is what `/enter` was built for in the first place.
   */
  const decision = storeEntryDecision({ ...base, sessionStoreId: null });
  assert.equal(decision.kind, 'enter');
});

test('the query survives the round trip — a filtered list is its own destination', () => {
  const decision = storeEntryDecision({
    ...base,
    sessionStoreId: 'seed-store-us',
    path: '/store/acme-in/products?query=status%3Aactive',
  });

  assert.equal(
    decision.url,
    '/enter/acme-in?returnPath=%2Fstore%2Facme-in%2Fproducts%3Fquery%3Dstatus%253Aactive',
  );
});

test('a return path naming ANOTHER store is dropped, not followed', () => {
  const decision = storeEntryDecision({
    ...base,
    sessionStoreId: 'seed-store-us',
    // Carrying this would scope the session to India and then land the merchant
    // back in the US path — the mismatch again, one redirect later.
    path: '/store/acme-us/products',
  });

  assert.equal(decision.url, '/enter/acme-in');
});

test('a missing path falls back to the store home rather than guessing one', () => {
  const decision = storeEntryDecision({ ...base, sessionStoreId: 'seed-store-us', path: null });
  assert.equal(decision.url, '/enter/acme-in');
});
