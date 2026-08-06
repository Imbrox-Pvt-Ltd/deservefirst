/**
 * Delivery · tests/rate-provider.test.mjs
 * What a carrier is allowed to tell a customer.
 *
 * The failure posture is what separates this from payments. A payment provider
 * that misbehaves costs one payment method; a shipping provider that misbehaves
 * can leave a checkout with NO options, which nobody can complete. So the rule
 * throughout is to lose as little as possible: one malformed rate is dropped,
 * not the whole response.
 *
 * Every rejection below is a rate that would mislead somebody — a price that
 * cannot be charged, a currency that reads as a different number, a delivery
 * window a customer would plan their week around.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertRateProviderValid,
  narrowRate,
  narrowRates,
  RateProviderInvalidError,
} from '../../../../dist/modules/delivery/domain/index.js';

const GBP = { currency: 'GBP' };

const rate = (overrides = {}) => ({
  code: 'express',
  name: 'Express',
  description: 'Next working day',
  totalMinor: 599,
  currency: 'GBP',
  ...overrides,
});

// ------------------------------------------------------- what it accepts

test('a well-formed rate comes through whole', async () => {
  const result = narrowRate(rate(), GBP);
  assert.deepEqual(result, {
    code: 'express',
    name: 'Express',
    description: 'Next working day',
    totalMinor: 599,
    currency: 'GBP',
    phoneRequired: false,
    minDeliveryDate: null,
    maxDeliveryDate: null,
  });
});

test('free shipping is a rate, not a missing one', async () => {
  assert.equal(narrowRate(rate({ totalMinor: 0 }), GBP).totalMinor, 0);
});

test('a delivery window is kept when the carrier commits to one', async () => {
  const result = narrowRate(
    rate({ minDeliveryDate: '2026-08-10', maxDeliveryDate: '2026-08-12' }),
    GBP,
  );
  assert.equal(result.minDeliveryDate, '2026-08-10');
  assert.equal(result.maxDeliveryDate, '2026-08-12');
});

// ------------------------------------------------------- what it refuses

test('a rate with no code is dropped, because a choice must survive a rename', async () => {
  /**
   * The code is the identity, not the name. A merchant renaming "Express" to
   * "Next day" must not silently reselect a different service — or none.
   */
  assert.equal(narrowRate(rate({ code: '' }), GBP), null);
  assert.equal(narrowRate(rate({ code: '   ' }), GBP), null);
});

test('a rate with no name is an unlabelled radio button', async () => {
  assert.equal(narrowRate(rate({ name: '' }), GBP), null);
});

test('a price that cannot be charged is dropped', async () => {
  /**
   * Fractional minor units are money that does not exist, and a total built
   * from them will not reconcile against what the customer paid.
   */
  for (const total of [5.5, Number.NaN, Number.POSITIVE_INFINITY, 'free', null, undefined]) {
    assert.equal(narrowRate(rate({ totalMinor: total }), GBP), null, String(total));
  }
});

test('a carrier does not pay the customer to take the parcel', async () => {
  assert.equal(narrowRate(rate({ totalMinor: -100 }), GBP), null);
});

test('a rate in another currency is dropped, not converted', async () => {
  /**
   * A £5 rate shown on a €40 order reads to the customer as five euros. There
   * is no exchange rate here, and inventing one would be worse than showing
   * nothing.
   */
  assert.equal(narrowRate(rate({ currency: 'EUR' }), GBP), null);
  assert.equal(narrowRate(rate({ currency: '' }), GBP), null);
  assert.equal(narrowRate(rate({ currency: 'gbp' }), GBP).currency, 'GBP', 'case is not a mismatch');
});

test('a backwards delivery window is dropped rather than shown', async () => {
  /**
   * "Arrives between Friday and Tuesday" read backwards is a promise the
   * carrier did not make, and a customer plans their week around it.
   */
  const result = narrowRate(
    rate({ minDeliveryDate: '2026-08-12', maxDeliveryDate: '2026-08-10' }),
    GBP,
  );
  assert.equal(result.minDeliveryDate, null);
  assert.equal(result.maxDeliveryDate, null);
  assert.equal(result.code, 'express', 'but the rate itself survives');
});

test('a date that is not a date is simply absent', async () => {
  const result = narrowRate(rate({ minDeliveryDate: 'soon', maxDeliveryDate: '2026-13-45' }), GBP);
  assert.equal(result.minDeliveryDate, null);
  assert.equal(result.maxDeliveryDate, null);
});

test('anything that is not a rate at all is dropped', async () => {
  for (const junk of [null, undefined, 'express', 42, []]) {
    assert.equal(narrowRate(junk, GBP), null, String(junk));
  }
});

// ------------------------------------------------ one bad rate is not all of them

test('a broken rate does not cost the customer the good ones beside it', async () => {
  /**
   * The property the whole checkout depends on. A carrier returning one
   * malformed option must not empty the shipping step.
   */
  const rates = narrowRates(
    [
      rate({ code: 'standard', name: 'Standard', totalMinor: 299 }),
      rate({ code: '', name: 'Broken' }),
      rate({ code: 'saturday', name: 'Saturday', totalMinor: 5.5 }),
      rate({ code: 'express', name: 'Express', totalMinor: 599 }),
    ],
    GBP,
  );

  assert.deepEqual(rates.map((entry) => entry.code), ['standard', 'express']);
});

test('a repeated code keeps the first, so a saved choice stays unambiguous', async () => {
  /**
   * A provider sending one code twice is confused about its own catalogue.
   * Picking the cheaper would hide that AND make the customer's stored choice
   * mean two different things.
   */
  const rates = narrowRates(
    [rate({ code: 'express', totalMinor: 599 }), rate({ code: 'express', totalMinor: 199 })],
    GBP,
  );
  assert.equal(rates.length, 1);
  assert.equal(rates[0].totalMinor, 599);
});

test('a provider that answers with nonsense contributes nothing, and nothing else breaks', async () => {
  for (const junk of [null, undefined, {}, 'rates', 42]) {
    assert.deepEqual(narrowRates(junk, GBP), [], String(junk));
  }
});

// ------------------------------------------------------------ registration

test('a callback URL must be https — the request carries an address', async () => {
  const provider = (url) => ({
    id: 'rp_1', appId: 'app_1', name: 'Carrier', callbackUrl: url, active: true,
  });

  for (const url of ['http://carrier.example/rates', 'http://localhost:3000/rates', 'nope']) {
    assert.throws(() => assertRateProviderValid(provider(url)), RateProviderInvalidError, url);
  }
  assertRateProviderValid(provider('https://carrier.example/rates'));
});

test('a provider a merchant cannot recognise, or an app we cannot reach, is refused', async () => {
  const base = {
    id: 'rp_1', appId: 'app_1', name: 'Carrier',
    callbackUrl: 'https://carrier.example/rates', active: true,
  };
  assert.throws(() => assertRateProviderValid({ ...base, name: ' ' }), RateProviderInvalidError);
  assert.throws(() => assertRateProviderValid({ ...base, appId: '' }), RateProviderInvalidError);
});
