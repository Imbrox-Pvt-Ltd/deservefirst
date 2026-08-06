/**
 * Orders · tests/order.test.mjs
 * A record of an agreement that already happened.
 *
 * An order is the first thing in this platform deliberately NOT kept up to
 * date. The numbers on it are what the customer saw and consented to, and a
 * merchant defending a charge, a refund or a tax return needs them to be
 * exactly that — so the tests are about what must never drift.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertOrderValid,
  buildOrderReference,
  OrderInvalidError,
  paymentStatusFor,
} from '../../../../dist/modules/orders/domain/index.js';

const order = (overrides = {}) => ({
  id: 'ord_1',
  reference: 'ORD-0001',
  customerId: 'cus_1',
  email: 'ada@example.com',
  currency: 'GBP',
  lines: [
    { variantId: 'v1', productId: 'p1', title: 'Linen Shirt', sku: 'LS-M', quantity: 2, unitPriceMinor: 1500 },
  ],
  shippingAddress: {
    name: 'Ada', line1: '12 Mill Lane', line2: null, city: 'Leeds',
    postalCode: 'LS1 1AA', countryCode: 'GB', phone: null,
  },
  shippingCode: 'standard',
  shippingName: 'Standard',
  subtotalMinor: 3000,
  shippingMinor: 499,
  taxMinor: 600,
  totalMinor: 4099,
  taxSource: 'manual',
  paymentStatus: 'pending',
  fulfilmentStatus: 'unfulfilled',
  placedAt: new Date('2026-08-06T12:00:00.000Z'),
  version: 1,
  ...overrides,
});

// ------------------------------------------------------------- the arithmetic

test('a total that does not equal its parts is refused', async () => {
  /**
   * Re-checked here even though checkout already computed it, because this is
   * the last place the numbers exist before becoming a permanent record. A
   * discrepancy is otherwise found by a customer disputing a charge.
   */
  const error = (() => {
    try {
      assertOrderValid(order({ totalMinor: 4000 }));
    } catch (thrown) {
      return thrown;
    }
    assert.fail('expected a refusal');
  })();

  assert.ok(error instanceof OrderInvalidError);
  assert.match(error.message, /4000.*4099/);
});

test('a subtotal that does not match the lines is refused', async () => {
  assert.throws(
    () => assertOrderValid(order({ subtotalMinor: 2000, totalMinor: 3099 })),
    OrderInvalidError,
  );
});

test('a correct order passes', async () => {
  assertOrderValid(order());
});

test('money that cannot be charged is refused', async () => {
  for (const broken of [{ taxMinor: -1 }, { shippingMinor: 4.5 }]) {
    assert.throws(() => assertOrderValid(order(broken)), OrderInvalidError);
  }
});

test('an order with nothing in it is not an order', async () => {
  assert.throws(
    () => assertOrderValid(order({ lines: [], subtotalMinor: 0, totalMinor: 1099 })),
    OrderInvalidError,
  );
});

test('an order nobody can be told about is refused', async () => {
  assert.throws(() => assertOrderValid(order({ email: '  ' })), OrderInvalidError);
});

test('a tax figure nobody can attribute is refused, even when it is zero', async () => {
  /**
   * "Zero because a provider calculated zero" and "zero because nobody looked"
   * are the same number and completely different facts. Only one can be
   * defended to an auditor.
   */
  assert.throws(
    () => assertOrderValid(order({ taxMinor: 0, totalMinor: 3499, taxSource: '' })),
    OrderInvalidError,
  );
  assertOrderValid(order({ taxMinor: 0, totalMinor: 3499, taxSource: 'not applicable' }));
});

// ------------------------------------------------------------- the reference

test('a reference is short and readable down a phone line', async () => {
  assert.equal(buildOrderReference('ORD-', 1), 'ORD-0001');
  assert.equal(buildOrderReference('ORD-', 1234), 'ORD-1234');
});

test('a reference is not a sort key once it outgrows its padding', async () => {
  /**
   * Written down because the opposite is the obvious assumption, and it is
   * wrong: as strings, 'ORD-10000' sorts BEFORE 'ORD-9999'. Padding only orders
   * references while they are the same length.
   *
   * Nothing should sort orders by reference. `placedAt` is the sortable column
   * and is indexed for it; the reference exists to be read aloud.
   */
  assert.ok(buildOrderReference('ORD-', 10000) < buildOrderReference('ORD-', 9999));
});

// --------------------------------------------------------- payment vs fulfilment

test('pending is its own status, not unpaid', async () => {
  /**
   * Cash on delivery and bank transfer live here. A merchant deciding what to
   * ship needs to tell "the customer has committed and will pay on delivery"
   * from "nobody has paid and nobody has promised to" — those are different
   * decisions about whether to put a parcel on a van.
   */
  assert.equal(paymentStatusFor('pending'), 'pending');
  assert.notEqual(paymentStatusFor('pending'), 'unpaid');
});

test('every session outcome maps to something a merchant can act on', async () => {
  assert.equal(paymentStatusFor('resolved'), 'paid');
  assert.equal(paymentStatusFor('rejected'), 'failed');
  assert.equal(paymentStatusFor('expired'), 'failed');
  assert.equal(paymentStatusFor('open'), 'unpaid');
  assert.equal(paymentStatusFor('redirected'), 'unpaid');
});

test('payment and fulfilment do not imply each other', async () => {
  /**
   * Cash on delivery ships unpaid; a pre-order is paid and unshipped.
   * Collapsing them into one status makes both unrepresentable, and they are
   * the two most common things a small shop does.
   */
  assertOrderValid(order({ paymentStatus: 'pending', fulfilmentStatus: 'fulfilled' }));
  assertOrderValid(order({ paymentStatus: 'paid', fulfilmentStatus: 'unfulfilled' }));
});
