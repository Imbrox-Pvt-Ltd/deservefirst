/**
 * Inventory · tests/locations.test.mjs
 * What archiving a location quietly does, and why two cases are refused.
 *
 * `active()` stops returning an archived location, and everything that counts
 * stock or picks a place to ship from reads `active()`. So archiving is not a
 * cosmetic state — it removes a location from the system's view while its rows
 * stay in the table. Both refusals below are about that gap:
 *
 *   Stock left behind stops being counted, with no adjustment explaining where
 *   it went. An inventory system that loses units silently is worse than one
 *   that refuses the button.
 *
 *   The last fulfilling location leaves a store that can take an order and
 *   cannot ship it — a state nothing else on the platform reports until a
 *   customer is already waiting.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  archiveLocationRefusal,
  assertLocationValid,
  InventoryInvariantError,
} from '../../../../dist/modules/inventory/domain/index.js';

const location = (over = {}) => ({
  id: 'loc-main',
  name: 'Main warehouse',
  address: '1 Dock Road',
  countryCode: 'GB',
  fulfilsOrders: true,
  archivedAt: null,
  ...over,
});

test('a location needs a name', () => {
  // Staff pick a location by name; an unnamed one cannot be chosen.
  assert.throws(() => assertLocationValid(location({ name: '  ' })), InventoryInvariantError);
});

test('the country must be one this install offers, not just two letters', () => {
  /**
   * `ZZ` passes a shape check and is not a country. It would store, and then no
   * tax rule, shipping zone or provider would ever match it — while the field
   * looked filled in.
   */
  assert.throws(() => assertLocationValid(location({ countryCode: 'ZZ' })), InventoryInvariantError);
  assert.throws(() => assertLocationValid(location({ countryCode: 'gb' })), InventoryInvariantError);
  assert.doesNotThrow(() => assertLocationValid(location({ countryCode: 'GB' })));
});

test('an empty location that is not the last shipper can be archived', () => {
  assert.equal(
    archiveLocationRefusal({ location: location(), unitsOnHand: 0, otherFulfillingCount: 2 }),
    null,
  );
});

test('a location still holding stock is refused, and the message says how much', () => {
  const refusal = archiveLocationRefusal({
    location: location(),
    unitsOnHand: 25,
    otherFulfillingCount: 2,
  });
  assert.ok(refusal);
  assert.match(refusal, /25 units/);
  // The way out belongs in the message; "cannot archive" alone is a dead end.
  assert.match(refusal, /Move or write the stock off/);
});

test('one unit reads as a unit, not "1 units"', () => {
  const refusal = archiveLocationRefusal({
    location: location(),
    unitsOnHand: 1,
    otherFulfillingCount: 2,
  });
  assert.match(refusal, /1 unit\b/);
});

test('the last location that fulfils orders is refused', () => {
  const refusal = archiveLocationRefusal({
    location: location(),
    unitsOnHand: 0,
    otherFulfillingCount: 0,
  });
  assert.ok(refusal);
  assert.match(refusal, /only location that fulfils orders/);
});

test('the last STOCK-ONLY location is not refused', () => {
  /**
   * A warehouse that never ships is not what keeps the store able to ship, so
   * archiving the last one of those is a merchant's business.
   */
  assert.equal(
    archiveLocationRefusal({
      location: location({ fulfilsOrders: false }),
      unitsOnHand: 0,
      otherFulfillingCount: 0,
    }),
    null,
  );
});

test('stock is checked before the fulfilment rule', () => {
  // Both wrong at once: the merchant should hear about the stock first, since
  // moving it is what unblocks them.
  const refusal = archiveLocationRefusal({
    location: location(),
    unitsOnHand: 9,
    otherFulfillingCount: 0,
  });
  assert.match(refusal, /9 units/);
});

test('restoring an already-archived location is never refused', () => {
  // The refusals are about ARCHIVING. Coming back is always allowed.
  assert.equal(
    archiveLocationRefusal({
      location: location({ archivedAt: new Date(0) }),
      unitsOnHand: 100,
      otherFulfillingCount: 0,
    }),
    null,
  );
});
