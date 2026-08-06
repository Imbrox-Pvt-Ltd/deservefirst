/**
 * Checkout · tests/place.test.mjs
 * Turning a checkout into an order and a payment.
 *
 * Several things must happen together here and none can be taken back cleanly.
 * The tests are about the ORDER they happen in, because the intuitive ordering
 * is the dangerous one: a payment opened before the order exists is money
 * moving against nothing, and a customer charged for a purchase no record
 * describes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { place } from '../../../../dist/modules/checkout/application/index.js';
import {
  CheckoutNotPlaceableError,
  StaleQuoteError,
} from '../../../../dist/modules/checkout/domain/index.js';

const provider = (overrides = {}) => ({
  id: 'pp_cod', appId: 'platform', name: 'Cash on delivery',
  methodKinds: ['offline'], currencies: [], countries: [],
  sessionUrl: null, testMode: false, active: true, ...overrides,
});

const checkout = (overrides = {}) => ({
  id: 'chk_1',
  status: 'open',
  currency: 'GBP',
  lines: [{ variantId: 'v1', quantity: 2, unitPriceMinor: 1500 }],
  email: 'ada@example.com',
  shippingAddress: {
    name: 'Ada', line1: '12 Mill Lane', city: 'Leeds', postalCode: 'LS1 1AA', countryCode: 'GB',
  },
  chosenRate: { code: 'standard', name: 'Standard', totalMinor: 499, phoneRequired: false },
  paymentProviderId: 'pp_cod',
  tax: { determined: true, amountMinor: 0, source: 'not applicable' },
  ...overrides,
});

/** Records the order things happened in, which is what these tests assert. */
function ports(overrides = {}) {
  const steps = [];
  return {
    steps,
    context: { availableRates: [{ code: 'standard', totalMinor: 499 }], provider: provider() },
    createOrder: async ({ totals }) => {
      steps.push(`order:${totals.totalMinor}`);
      return { id: 'ord_1', reference: 'ORD-0001' };
    },
    markPlaced: async () => {
      steps.push('closed');
    },
    openSession: async ({ amountMinor }) => {
      steps.push(`session:${amountMinor}`);
      return { id: 'ps_1', status: 'pending' };
    },
    ...overrides,
  };
}

const thrown = async (fn) => {
  try {
    await fn();
  } catch (error) {
    return error;
  }
  assert.fail('expected this to be refused');
};

// ------------------------------------------------------------- the ordering

test('the order is durable before anybody is asked for money', async () => {
  /**
   * The whole reason this ordering is written down. Payment first means money
   * moving against nothing — a customer charged for a purchase no record
   * describes, and nobody able to say what it was for.
   */
  const p = ports();
  await place(checkout(), p);
  assert.deepEqual(p.steps, ['order:3499', 'closed', 'session:3499']);
});

test('the checkout closes before the payment, so a double submit cannot make two orders', async () => {
  /**
   * A customer pressing pay twice while a provider is slow. Two orders is worse
   * than one payment that has to be retried.
   */
  const p = ports();
  await place(checkout(), p);
  assert.ok(p.steps.indexOf('closed') < p.steps.indexOf('session:3499'));
});

test('the payment is opened for exactly what the checkout totalled', async () => {
  /**
   * 2 × £15.00 + £4.99 delivery + no tax. A session opened for a different
   * amount is a provider authorising something the customer never agreed to.
   */
  const p = ports();
  const placed = await place(checkout(), p);
  assert.ok(p.steps.includes('session:3499'));
  assert.equal(placed.paymentStatus, 'pending');
  assert.equal(placed.reference, 'ORD-0001');
});

// ---------------------------------------------------------- when it refuses

test('nothing is written when the checkout is not ready', async () => {
  const p = ports();
  const error = await thrown(() => place(checkout({ email: null }), p));

  assert.ok(error instanceof CheckoutNotPlaceableError);
  assert.deepEqual(p.steps, [], 'no order, no session, no closed checkout');
});

test('nothing is written when the quote has gone stale', async () => {
  /**
   * The delivery price changed between quoting and paying. Refusing before any
   * row exists is what lets the customer be sent back to a fresh quote.
   */
  const p = ports({
    context: { availableRates: [{ code: 'standard', totalMinor: 999 }], provider: provider() },
  });

  const error = await thrown(() => place(checkout(), p));
  assert.ok(error instanceof StaleQuoteError);
  assert.deepEqual(p.steps, []);
});

test('nothing is written when the payment method was deactivated', async () => {
  const p = ports({
    context: { availableRates: [{ code: 'standard', totalMinor: 499 }], provider: provider({ active: false }) },
  });

  await thrown(() => place(checkout(), p));
  assert.deepEqual(p.steps, []);
});

// ------------------------------------------------- when the provider lets us down

test('a payment that cannot be opened leaves the order standing, unpaid', async () => {
  /**
   * Deleting it would destroy the only record that the customer agreed to this,
   * at the moment we are least sure what happened — the provider may have taken
   * the money and failed to tell us. An unpaid order is visible, chaseable and
   * cancellable by a human; a deleted one is not.
   */
  const logged = [];
  const p = ports({
    openSession: async () => {
      throw new Error('provider unreachable');
    },
    log: (message, detail) => logged.push({ message, detail }),
  });

  const placed = await place(checkout(), p);

  assert.equal(placed.orderId, 'ord_1');
  assert.equal(placed.reference, 'ORD-0001', 'the customer still has a reference to quote');
  assert.equal(placed.paymentSessionId, null);
  assert.equal(placed.paymentStatus, 'unpaid');
});

test('a failed payment is reported loudly enough for somebody to act on', async () => {
  /**
   * An unpaid order nobody is told about is one nobody chases. The reference is
   * in the log because that is what a merchant searches by.
   */
  const logged = [];
  const p = ports({
    openSession: async () => {
      throw new Error('provider unreachable');
    },
    log: (message, detail) => logged.push({ message, detail }),
  });

  await place(checkout(), p);

  assert.equal(logged.length, 1);
  assert.match(logged[0].message, /order stands unpaid/);
  assert.equal(logged[0].detail.reference, 'ORD-0001');
  assert.match(String(logged[0].detail.reason), /unreachable/);
});

test('the checkout is still closed even when the payment failed', async () => {
  /**
   * The order exists, so the checkout must not be usable again — otherwise
   * retrying produces a second order for the same basket.
   */
  const p = ports({
    openSession: async () => {
      throw new Error('nope');
    },
  });

  await place(checkout(), p);
  assert.ok(p.steps.includes('closed'));
});
