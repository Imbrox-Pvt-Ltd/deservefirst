/**
 * Checkout · tests/gift-card-place.test.mjs
 * Spending a gift card at the moment an order is placed.
 *
 * A gift card is money somebody has already paid the shop for, which makes the
 * failure modes here different from a discount's and worse:
 *
 *   · **Charged twice.** The card is debited AND the provider is asked for the
 *     full total. The customer pays £50 for a £30 order and the card is empty.
 *   · **Spent for nothing.** The card is debited and the order fails to write,
 *     so the balance is gone and there is no order to show for it.
 *   · **Spent twice.** Two tabs place at once, both quoting the same £50 card,
 *     and £100 of goods leave for £50.
 *   · **Re-priced at the last second.** The balance moved after the page was
 *     rendered and the shopper is charged more than the screen said.
 *
 * Each of those is one test below, driven through `place` with recording ports,
 * because they are all about ORDER OF OPERATIONS and no amount of reading the
 * arithmetic shows the order.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { place } from '../../../../dist/modules/checkout/application/place.js';

const CARD = { cardId: 'gc_1', lastFour: '46V5', amountMinor: 2000 };

/**
 * A registration `supports()` will actually accept.
 *
 * Written out in full rather than as the three fields this file cares about,
 * because `assertPlaceable` re-asks the provider through the real `supports` —
 * and a shorter double would fail on `active` being undefined, which is a test
 * failing for a reason that has nothing to do with gift cards. B31-004's lesson
 * in the other direction: the double has to be as hard to satisfy as
 * production, and no harder.
 */
const PROVIDER = {
  id: 'opm_cod',
  appId: 'app_offline',
  name: 'Cash on delivery',
  methodKinds: ['offline'],
  currencies: [],
  countries: [],
  sessionUrl: null,
  testMode: false,
  active: true,
};

/** A checkout that is ready to place, with a card applied. */
const checkoutWith = (overrides = {}) => ({
  id: 'c1',
  status: 'open',
  currency: 'USD',
  lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 4500 }],
  email: 'buyer@example.test',
  shippingAddress: {
    name: 'B',
    line1: '1 St',
    city: 'Portland',
    postalCode: '97205',
    countryCode: 'US',
  },
  chosenRate: { code: 'standard', name: 'Standard', totalMinor: 499, phoneRequired: false },
  paymentProviderId: 'opm_cod',
  tax: { determined: true, amountMinor: 0, source: 'not applicable' },
  discount: null,
  giftCard: CARD,
  ...overrides,
});

/** Ports that record what was called, in the order it was called. */
function ports(overrides = {}) {
  const calls = [];
  const base = {
    context: {
      availableRates: [{ code: 'standard', totalMinor: 499 }],
      provider: PROVIDER,
      discount: null,
      giftCard: { cardId: CARD.cardId, amountMinor: CARD.amountMinor },
    },
    createOrder: async ({ totals }) => {
      calls.push({ what: 'createOrder', totals });
      return { id: 'ord_1', reference: 'ORD-0001' };
    },
    markPlaced: async () => {
      calls.push({ what: 'markPlaced' });
    },
    openSession: async ({ amountMinor }) => {
      calls.push({ what: 'openSession', amountMinor });
      return { id: 'ps_1', status: 'pending' };
    },
    redeemGiftCard: async ({ cardId, amountMinor }) => {
      calls.push({ what: 'redeemGiftCard', cardId, amountMinor });
      return true;
    },
    refundGiftCard: async ({ cardId, amountMinor }) => {
      calls.push({ what: 'refundGiftCard', cardId, amountMinor });
    },
    log: () => {},
  };
  return { calls, ports: { ...base, ...overrides, context: { ...base.context, ...(overrides.context ?? {}) } } };
}

const names = (calls) => calls.map((call) => call.what);

test('the provider is asked for what is LEFT, not the order total', async () => {
  /**
   * The charged-twice failure. The order is 4500 + 499 = 4999 and the card pays
   * 2000, so a payment method must be asked for 2999 — the card has already
   * taken its share.
   */
  const { calls, ports: p } = ports();
  await place(checkoutWith(), p);

  const session = calls.find((call) => call.what === 'openSession');
  assert.equal(session.amountMinor, 2999);
});

test('the order records its own total, undiminished by the card', async () => {
  /**
   * The other half of the same decision. The shop sold 4999 of goods and
   * delivery; a gift card does not change that, and an order recording 2999
   * would understate what was sold and the base its tax was worked out on.
   */
  const { calls, ports: p } = ports();
  await place(checkoutWith(), p);

  const created = calls.find((call) => call.what === 'createOrder');
  assert.equal(created.totals.totalMinor, 4999);
  assert.equal(created.totals.giftCardMinor, 2000);
  assert.equal(created.totals.amountDueMinor, 2999);
});

test('the card is debited BEFORE the order is written', async () => {
  /**
   * Order of operations, and the direction matters. Debiting after the order
   * would let two simultaneous placements both pass the balance check and both
   * write orders — goods gone, money short. Debiting first makes the database
   * the arbiter and moves the worst case to the recoverable side.
   */
  const { calls, ports: p } = ports();
  await place(checkoutWith(), p);

  assert.deepEqual(names(calls), ['redeemGiftCard', 'createOrder', 'markPlaced', 'openSession']);
});

test('a card debited for an order that fails to write is refunded', async () => {
  /** The spent-for-nothing failure. */
  const { calls, ports: p } = ports({
    createOrder: async () => {
      throw new Error('the order table is on fire');
    },
  });

  await assert.rejects(() => place(checkoutWith(), p), /on fire/);
  assert.deepEqual(names(calls), ['redeemGiftCard', 'refundGiftCard']);

  const refund = calls.find((call) => call.what === 'refundGiftCard');
  assert.equal(refund.amountMinor, 2000, 'exactly what was taken, not the order total');
});

test('losing the race for the balance refuses the placement', async () => {
  /**
   * The spent-twice failure, from the losing side. `redeem` reporting false is
   * the database saying somebody else got there first, and the only safe answer
   * is to stop — not to place the order and hope.
   */
  const { calls, ports: p } = ports({ redeemGiftCard: async () => false });

  await assert.rejects(() => place(checkoutWith(), p), /no longer has enough balance/);
  // Nothing was written, and nothing to refund: the deduct never took.
  assert.deepEqual(names(calls), []);
});

test('a balance that moved since the page was rendered refuses', async () => {
  /**
   * The re-priced failure. The checkout was quoted 2000 and the card would now
   * only pay 500 — the shopper would be asked for 2499 having been shown 2999.
   * Refused rather than silently re-quoted.
   */
  const { calls, ports: p } = ports({
    context: { giftCard: { cardId: CARD.cardId, amountMinor: 500 } },
  });

  await assert.rejects(() => place(checkoutWith(), p), /amount this gift card will cover has changed/);
  assert.deepEqual(names(calls), [], 'refused before anything was taken');
});

test('a card that has gone entirely refuses too', async () => {
  const { calls, ports: p } = ports({ context: { giftCard: null } });

  await assert.rejects(() => place(checkoutWith(), p), /can no longer be used/);
  assert.deepEqual(names(calls), []);
});

test('a checkout with no card places exactly as before', async () => {
  /**
   * The regression guard. Every order on the platform goes through this path,
   * and the gift-card branch must be invisible to the ones without one.
   */
  const { calls, ports: p } = ports({ context: { giftCard: null } });
  await place(checkoutWith({ giftCard: null }), p);

  assert.deepEqual(names(calls), ['createOrder', 'markPlaced', 'openSession']);
  const session = calls.find((call) => call.what === 'openSession');
  assert.equal(session.amountMinor, 4999, 'the whole total, with nothing pre-paid');
});
