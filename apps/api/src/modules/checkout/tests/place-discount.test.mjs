/**
 * Checkout · tests/place-discount.test.mjs
 * Who takes the last use of a code, and what happens if the order then fails.
 *
 * `countRedemption` existed, was correct, was tested — and nothing called it.
 * A guarded UPDATE that no caller reaches is not a limit; it is a column that
 * stays at zero while the code is used forever. These tests are about the wire,
 * not the SQL: that a redemption is claimed, that it is claimed BEFORE an order
 * exists, that a refused claim stops the order, and that a claim taken for an
 * order which never got written is given back.
 *
 * The ordering is the one to argue with, so it is stated here as well as in the
 * code. Claiming first can leave a code one use short if the write then fails —
 * a support question. Claiming last lets two simultaneous orders both take the
 * last use — money given away that no merchant authorised. This platform
 * prefers the support question.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { place } from '../../../../dist/modules/checkout/application/index.js';
import { StaleQuoteError } from '../../../../dist/modules/checkout/domain/index.js';

const checkout = (over = {}) => ({
  id: 'chk_1',
  status: 'open',
  currency: 'GBP',
  lines: [{ variantId: 'v1', quantity: 2, unitPriceMinor: 1500 }],
  email: 'ada@example.com',
  shippingAddress: {
    name: 'Ada Lovelace',
    line1: '12 Mill Lane',
    city: 'Leeds',
    postalCode: 'LS1 1AA',
    countryCode: 'GB',
  },
  chosenRate: { code: 'standard', name: 'Standard', totalMinor: 499, phoneRequired: false },
  paymentProviderId: 'pp_cod',
  tax: { determined: true, amountMinor: 600, source: 'manual' },
  discount: { code: 'SAVE10', amountMinor: 300 },
  ...over,
});

/**
 * Ports that record the ORDER things happened in, because that is the property
 * under test — every one of these could be called and the limit still breached
 * if the claim came second.
 */
const ports = (over = {}) => {
  const calls = [];
  const base = {
    calls,
    context: {
      availableRates: [{ code: 'standard', totalMinor: 499 }],
      provider: {
        id: 'pp_cod',
        appId: 'platform',
        name: 'Cash on delivery',
        methodKinds: ['offline'],
        currencies: [],
        countries: [],
        sessionUrl: null,
        testMode: false,
        active: true,
      },
      discount: { id: 'd1', code: 'SAVE10', amountMinor: 300 },
    },
    createOrder: async ({ totals }) => {
      calls.push(`createOrder:${totals.totalMinor}`);
      return { id: 'ord_1', reference: '#1001' };
    },
    markPlaced: async () => {
      calls.push('markPlaced');
    },
    openSession: async ({ amountMinor }) => {
      calls.push(`openSession:${amountMinor}`);
      return { id: 'sess_1', status: 'pending' };
    },
    claimDiscount: async ({ code }) => {
      calls.push(`claim:${code}`);
      return true;
    },
    releaseDiscount: async () => {
      calls.push('release');
    },
    log: () => {},
  };
  return { ...base, ...over, calls };
};

test('placing a discounted checkout claims the redemption', async () => {
  const p = ports();
  await place(checkout(), p);

  assert.ok(p.calls.includes('claim:SAVE10'), 'the count must actually move when an order is placed');
});

test('the claim happens BEFORE the order exists', async () => {
  /**
   * The property, not the call. If the claim came after `createOrder`, two
   * customers placing at once would both pass the earlier check and both get
   * the discount — the last-of-ten code used eleven times.
   */
  const p = ports();
  await place(checkout(), p);

  const claimAt = p.calls.indexOf('claim:SAVE10');
  const orderAt = p.calls.findIndex((entry) => entry.startsWith('createOrder'));

  assert.ok(claimAt >= 0 && orderAt >= 0);
  assert.ok(claimAt < orderAt, `claim must precede the order — got ${p.calls.join(' → ')}`);
});

test('a code with nothing left refuses, and no order is written', async () => {
  const p = ports({
    claimDiscount: async () => false,
  });

  const error = await place(checkout(), p).catch((thrown) => thrown);

  assert.ok(error instanceof StaleQuoteError, 'a code used up mid-checkout is a stale quote');
  assert.equal(error.what, 'discount');
  assert.equal(error.status, 409);
  assert.ok(
    !p.calls.some((entry) => entry.startsWith('createOrder')),
    'refusing after writing the order would be the over-redemption this prevents',
  );
});

test('the amount charged is the discounted total, not the full one', async () => {
  // 3000 goods − 300 discount + 499 delivery + 600 tax.
  const p = ports();
  await place(checkout(), p);

  assert.ok(p.calls.includes('openSession:3799'), `got ${p.calls.join(' → ')}`);
  assert.ok(!p.calls.includes('openSession:4099'), 'the full price is what the shopper was NOT shown');
});

test('a claim is given back when the order fails to write', async () => {
  /**
   * Otherwise every failed attempt silently burns a use, and a merchant's
   * "10 uses" code quietly becomes a 3-use one during a database wobble.
   */
  const p = ports({
    createOrder: async () => {
      throw new Error('the database went away');
    },
  });

  await assert.rejects(() => place(checkout(), p), /database went away/);
  assert.deepEqual(p.calls, ['claim:SAVE10', 'release'], `got ${p.calls.join(' → ')}`);
});

test('a release that itself fails does not hide the error the customer is waiting on', async () => {
  const p = ports({
    createOrder: async () => {
      throw new Error('the database went away');
    },
    releaseDiscount: async () => {
      throw new Error('and it is still away');
    },
  });

  await assert.rejects(() => place(checkout(), p), /database went away/);
});

test('a checkout with no code claims nothing', async () => {
  const p = ports({ context: { ...ports().context, discount: null } });
  await place(checkout({ discount: null }), p);

  assert.ok(!p.calls.some((entry) => entry.startsWith('claim')));
  assert.ok(p.calls.includes('openSession:4099'), 'and pays the undiscounted total');
});

test('a store with no discounts module places exactly as before', async () => {
  /**
   * The ports are optional so a store without the module is not obliged to
   * grow one. Losing that would make the module mandatory by accident.
   */
  const p = ports({ claimDiscount: undefined, releaseDiscount: undefined });
  const placed = await place(checkout({ discount: null }), {
    ...p,
    context: { ...p.context, discount: null },
  });

  assert.equal(placed.reference, '#1001');
});
