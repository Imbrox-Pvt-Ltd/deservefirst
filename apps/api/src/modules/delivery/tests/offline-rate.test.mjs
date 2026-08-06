/**
 * Delivery · tests/offline-rate.test.mjs
 * Flat rate, free over £50, collect in store.
 *
 * The rates most stores launch with, before anybody integrates a courier — and
 * the ones a merchant configures by hand, which is where the interesting
 * mistakes are. A band typed the wrong way round, a "free" rate that charges, a
 * threshold that excludes the customer who spent exactly the threshold.
 *
 * They produce the same `ShippingRate` a carrier returns, so a checkout never
 * learns where an option came from. That is what lets UPS join the list later
 * without anything downstream changing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applies,
  assertOfflineRateValid,
  offlineRatesFor,
  OfflineRateInvalidError,
  toShippingRate,
} from '../../../../dist/modules/delivery/domain/index.js';

const rate = (overrides = {}) => ({
  id: 'osr_1',
  code: 'standard',
  name: 'Standard delivery',
  description: '2–3 working days',
  basis: 'flat',
  priceMinor: 499,
  min: null,
  max: null,
  active: true,
  ...overrides,
});

const order = (items) => ({
  currency: 'GBP',
  destination: { countryCode: 'GB' },
  items,
});

const item = (priceMinor, quantity = 1, grams = 100) => ({
  variantId: 'v1',
  quantity,
  grams,
  priceMinor,
});

// ------------------------------------------------------------- when it applies

test('a flat rate applies whatever is in the basket', async () => {
  assert.equal(applies(rate(), order([item(100)])), true);
  assert.equal(applies(rate(), order([item(1_000_00)])), true);
});

test('a threshold includes the customer who spent exactly the threshold', async () => {
  /**
   * "Free over £50" and a £50 order disagree about `>` versus `>=` in a way
   * that always resolves against the shop — the customer believes they
   * qualified, and the checkout says otherwise.
   */
  const free = rate({ basis: 'price_based', priceMinor: 0, min: 5000 });
  assert.equal(applies(free, order([item(5000)])), true, 'exactly £50 qualifies');
  assert.equal(applies(free, order([item(4999)])), false);
});

test('a price band counts quantity, not lines', async () => {
  const band = rate({ basis: 'price_based', min: 5000 });
  assert.equal(applies(band, order([item(2500, 2)])), true);
  assert.equal(applies(band, order([item(2500, 1)])), false);
});

test('a weight band is decided by what the parcel weighs, not what it costs', async () => {
  /**
   * A store selling feathers and anvils needs the two bases to be different
   * questions, which is why they are not one "threshold".
   */
  const heavy = rate({ basis: 'weight_based', min: 2000 });
  assert.equal(applies(heavy, order([item(100, 1, 2500)])), true);
  assert.equal(applies(heavy, order([item(100_00, 1, 500)])), false, 'expensive is not heavy');
});

test('an upper bound excludes what is above it and includes what is on it', async () => {
  const light = rate({ basis: 'weight_based', max: 1000 });
  assert.equal(applies(light, order([item(100, 1, 1000)])), true);
  assert.equal(applies(light, order([item(100, 1, 1001)])), false);
});

test('a disabled rate never applies', async () => {
  assert.equal(applies(rate({ active: false }), order([item(100)])), false);
});

// ------------------------------------------------------------- what it becomes

test('an offline rate is indistinguishable from a carrier’s', async () => {
  /**
   * The property that lets UPS join the list later without a checkout that
   * branches on where an option came from.
   */
  const result = toShippingRate(rate(), 'gbp');
  assert.deepEqual(result, {
    code: 'standard',
    name: 'Standard delivery',
    description: '2–3 working days',
    totalMinor: 499,
    currency: 'GBP',
    phoneRequired: false,
    minDeliveryDate: null,
    maxDeliveryDate: null,
  });
});

test('collection asks for a phone number; delivery does not', async () => {
  /**
   * A shop ringing to say "your order is ready" has no other way to do it, and
   * finding that out after the customer has left is too late.
   */
  assert.equal(toShippingRate(rate({ basis: 'pickup' }), 'GBP').phoneRequired, true);
  assert.equal(toShippingRate(rate({ basis: 'flat' }), 'GBP').phoneRequired, false);
});

test('a merchant’s own rate promises no delivery date', async () => {
  /**
   * Setting a flat rate is not committing to a carrier's window, and inventing
   * one would be a promise nobody made.
   */
  const result = toShippingRate(rate(), 'GBP');
  assert.equal(result.minDeliveryDate, null);
  assert.equal(result.maxDeliveryDate, null);
});

test('free shipping is a rate, not the absence of one', async () => {
  const result = toShippingRate(rate({ basis: 'free', priceMinor: 0, name: 'Free delivery' }), 'GBP');
  assert.equal(result.totalMinor, 0);
  assert.equal(result.name, 'Free delivery');
});

// ------------------------------------------------------------------ the list

test('the options a customer sees are cheapest first', async () => {
  const rates = offlineRatesFor(
    [
      rate({ code: 'express', name: 'Express', priceMinor: 999 }),
      rate({ code: 'standard', name: 'Standard', priceMinor: 499 }),
      rate({ code: 'pickup', name: 'Collect', basis: 'pickup', priceMinor: 0 }),
    ],
    order([item(1000)]),
  );

  assert.deepEqual(rates.map((entry) => entry.code), ['pickup', 'standard', 'express']);
});

test('rates that do not apply are simply absent', async () => {
  const rates = offlineRatesFor(
    [
      rate({ code: 'standard', priceMinor: 499 }),
      rate({ code: 'freeover50', basis: 'price_based', priceMinor: 0, min: 5000 }),
    ],
    order([item(1000)]),
  );

  assert.deepEqual(rates.map((entry) => entry.code), ['standard']);
});

// ------------------------------------------------------------------ validation

test('a band typed the wrong way round is refused, not silently dead', async () => {
  /**
   * Refused rather than never applying: a merchant who swapped the two numbers
   * would otherwise watch a rate they configured simply never appear, with
   * nothing to explain it.
   */
  assert.throws(
    () => assertOfflineRateValid(rate({ basis: 'price_based', min: 5000, max: 1000 })),
    OfflineRateInvalidError,
  );
});

test('a "free" rate that charges is refused', async () => {
  /**
   * The label is what a customer reads before choosing.
   */
  assert.throws(
    () => assertOfflineRateValid(rate({ basis: 'free', priceMinor: 499 })),
    OfflineRateInvalidError,
  );
  assertOfflineRateValid(rate({ basis: 'free', priceMinor: 0 }));
});

test('a price that cannot be charged is refused', async () => {
  for (const price of [-100, 4.5, Number.NaN]) {
    assert.throws(() => assertOfflineRateValid(rate({ priceMinor: price })), OfflineRateInvalidError);
  }
});

test('a rate with no code is refused, because a saved choice is matched on it', async () => {
  assert.throws(() => assertOfflineRateValid(rate({ code: '  ' })), OfflineRateInvalidError);
});

test('a rate a customer cannot name is refused', async () => {
  assert.throws(() => assertOfflineRateValid(rate({ name: '' })), OfflineRateInvalidError);
});
