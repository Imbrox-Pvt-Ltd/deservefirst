/**
 * Discounts · tests/discounts.test.mjs
 * What a code takes off a basket, and every way it must refuse.
 *
 * `B24-004` recorded Discounts as a missing product. The thing that makes this
 * a product rather than a list of strings is `evaluate`: a checkout asks it a
 * question and the answer changes a total. So these tests are mostly about
 * money, and the two that matter most are about money going the wrong way.
 *
 * **Rounding goes down.** 10% of 1999 is 199.9 minor units. Rounding up would
 * give away a penny per order that nobody decided to give away, and rounding to
 * a fraction would produce a total no payment provider can charge.
 *
 * **A discount never exceeds the basket.** £20 off a £5 basket takes £5. A
 * negative total is not a refund; it is a bug that reaches a card processor.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertDiscountValid,
  DiscountRuleError,
  evaluate,
  normaliseCode,
  normaliseCurrency,
} from '../../../../dist/modules/discounts/domain/index.js';

const discount = (over = {}) => ({
  id: 'd1',
  code: 'SAVE10',
  kind: 'percentage',
  value: 10,
  status: 'active',
  currency: null,
  startsAt: null,
  endsAt: null,
  minimumSubtotalMinor: null,
  usageLimit: null,
  usageCount: 0,
  version: 1,
  ...over,
});

const basket = (over = {}) => ({
  subtotalMinor: 1999,
  currency: 'USD',
  at: new Date('2026-08-09T12:00:00Z'),
  ...over,
});

// ------------------------------------------------------------------- the money

test('a percentage rounds DOWN to whole minor units', () => {
  // 10% of 1999 is 199.9 — the shop keeps the penny it did not decide to give.
  const result = evaluate(discount(), basket());
  assert.deepEqual(result, { ok: true, amountMinor: 199 });
});

test('a discount never takes more than the basket holds', () => {
  /**
   * £20 off a £5 basket takes £5. A negative total is not a refund; it is a
   * number that reaches a payment provider.
   */
  const result = evaluate(discount({ kind: 'fixed', value: 2000, currency: 'USD' }), basket({ subtotalMinor: 500 }));
  assert.deepEqual(result, { ok: true, amountMinor: 500 });
});

test('a negative basket is refused rather than discounted the wrong way', () => {
  /**
   * 10% of −500 used to come back as −500: the percentage went negative, and
   * the cap at the basket kept it there. A negative amount is not a discount;
   * it is a surcharge the evaluate endpoint invented.
   */
  const percentage = evaluate(discount(), basket({ subtotalMinor: -500 }));
  assert.equal(percentage.ok, false);
  assert.equal(percentage.reason, 'discount.basketInvalid');
  assert.deepEqual(percentage.params, {});

  const fixed = evaluate(
    discount({ kind: 'fixed', value: 500, currency: 'USD' }),
    basket({ subtotalMinor: -100 }),
  );
  assert.equal(fixed.ok, false);
  assert.equal(fixed.reason, 'discount.basketInvalid');
});

test('an unreadable basket is refused rather than priced as null', () => {
  const result = evaluate(discount(), basket({ subtotalMinor: Number.NaN }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'discount.basketInvalid');
});

test('a zero basket still prices at zero rather than refusing', () => {
  assert.deepEqual(evaluate(discount(), basket({ subtotalMinor: 0 })), { ok: true, amountMinor: 0 });
});

test('a fixed amount comes off exactly', () => {
  const result = evaluate(discount({ kind: 'fixed', value: 500, currency: 'USD' }), basket({ subtotalMinor: 2500 }));
  assert.deepEqual(result, { ok: true, amountMinor: 500 });
});

test('a fixed amount refuses a basket in another currency', () => {
  /**
   * Converting would mean inventing a rate — the same refusal catalog adoption
   * makes when a partner's line is priced in another currency.
   */
  const result = evaluate(discount({ kind: 'fixed', value: 500, currency: 'GBP' }), basket({ currency: 'USD' }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'discount.currencyMismatch');
  assert.deepEqual(result.params, { expected: 'GBP', basket: 'USD' });
});

test('a fixed amount treats usd and USD as the same currency', () => {
  /**
   * Checkout stores the basket as `USD`. A code stored as `usd` used to refuse
   * with "That code is in usd, and this basket is in USD" — the same currency,
   * spelled two ways, and the shopper could not use a code the merchant had
   * just created.
   */
  const storedLower = evaluate(
    discount({ kind: 'fixed', value: 500, currency: 'usd' }),
    basket({ currency: 'USD', subtotalMinor: 2500 }),
  );
  assert.deepEqual(storedLower, { ok: true, amountMinor: 500 });

  const basketLower = evaluate(
    discount({ kind: 'fixed', value: 500, currency: 'USD' }),
    basket({ currency: 'usd', subtotalMinor: 2500 }),
  );
  assert.deepEqual(basketLower, { ok: true, amountMinor: 500 });
});

// ------------------------------------------------------------- when it applies

test('a code that is not active does not apply', () => {
  for (const status of ['draft', 'archived']) {
    const result = evaluate(discount({ status }), basket());
    assert.equal(result.ok, false);
  }
});

test('a code refuses before it starts and after it ends, and says which', () => {
  /**
   * The DATE travels as a value now (**B66-001**). It used to be baked into an
   * English sentence — `That code starts on 2026-09-01.` — which froze both the
   * wording and the format for every shopper in the world, and made the whole
   * string untranslatable.
   */
  const early = evaluate(
    discount({ startsAt: new Date('2026-09-01T00:00:00Z') }),
    basket({ at: new Date('2026-08-09T12:00:00Z') }),
  );
  assert.equal(early.ok, false);
  assert.equal(early.reason, 'discount.notStarted');
  assert.deepEqual(early.params, { starts: '2026-09-01' });

  const late = evaluate(
    discount({ endsAt: new Date('2026-08-03T00:00:00Z') }),
    basket({ at: new Date('2026-08-09T12:00:00Z') }),
  );
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'discount.ended', 'a shopper holding a code needs to know which rule failed');
  assert.deepEqual(late.params, { ends: '2026-08-03' });
});

test('a basket below the minimum does not qualify', () => {
  const result = evaluate(discount({ minimumSubtotalMinor: 2000 }), basket({ subtotalMinor: 1500 }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'discount.belowMinimum');
  /**
   * The SHORTFALL as well as the minimum, because a shopper's next move is
   * "add £5 more" and no sentence can say that without the number.
   */
  assert.deepEqual(result.params, { minimumMinor: 2000, shortfallMinor: 500, currency: 'USD' });
});

test('a code stops applying once its usage limit is reached', () => {
  const atLimit = evaluate(discount({ usageLimit: 2, usageCount: 2 }), basket());
  assert.equal(atLimit.ok, false);

  const underLimit = evaluate(discount({ usageLimit: 2, usageCount: 1 }), basket());
  assert.equal(underLimit.ok, true);
});

// -------------------------------------------------------------------- the code

test('a code is upper-cased and trimmed', () => {
  // `SAVE10` and `save10` are the same code to the person reading an email.
  assert.equal(normaliseCode('  save10 '), 'SAVE10');
});

test('a currency is upper-cased and trimmed', () => {
  assert.equal(normaliseCurrency('  usd '), 'USD');
});

test('a code with a space is refused', () => {
  assert.throws(
    () => assertDiscountValid({ code: 'BAD CODE', kind: 'percentage', value: 10, currency: null, startsAt: null, endsAt: null, minimumSubtotalMinor: null, usageLimit: null }),
    (error) => error instanceof DiscountRuleError && error.field === 'code',
  );
});

test('a percentage over 100 is refused', () => {
  assert.throws(
    () => assertDiscountValid({ code: 'HALF', kind: 'percentage', value: 150, currency: null, startsAt: null, endsAt: null, minimumSubtotalMinor: null, usageLimit: null }),
    (error) => error instanceof DiscountRuleError && error.field === 'value',
  );
});

test('a fixed amount without a currency is refused', () => {
  /** 5 of what? The same pairing rule catalog lines already enforce. */
  assert.throws(
    () => assertDiscountValid({ code: 'FIVE', kind: 'fixed', value: 500, currency: null, startsAt: null, endsAt: null, minimumSubtotalMinor: null, usageLimit: null }),
    (error) => error instanceof DiscountRuleError && error.field === 'currency',
  );
});

test('a fixed amount with a currency that is not three letters is refused', () => {
  assert.throws(
    () =>
      assertDiscountValid({
        code: 'FIVE',
        kind: 'fixed',
        value: 500,
        currency: 'DOLLARS',
        startsAt: null,
        endsAt: null,
        minimumSubtotalMinor: null,
        usageLimit: null,
      }),
    (error) =>
      error instanceof DiscountRuleError &&
      error.field === 'currency' &&
      error.reason === 'discount.rule.currencyInvalid',
  );
});

test('a fixed amount whose currency is lowercase is still valid', () => {
  assert.doesNotThrow(() =>
    assertDiscountValid({
      code: 'FIVE',
      kind: 'fixed',
      value: 500,
      currency: 'usd',
      startsAt: null,
      endsAt: null,
      minimumSubtotalMinor: null,
      usageLimit: null,
    }),
  );
});

test('a window that ends before it starts is refused', () => {
  assert.throws(
    () =>
      assertDiscountValid({
        code: 'WINDOW',
        kind: 'percentage',
        value: 10,
        currency: null,
        startsAt: new Date('2026-09-30T00:00:00Z'),
        endsAt: new Date('2026-09-01T00:00:00Z'),
        minimumSubtotalMinor: null,
        usageLimit: null,
      }),
    (error) => error instanceof DiscountRuleError && error.field === 'endsAt',
  );
});

test('a value of zero or less is refused', () => {
  for (const value of [0, -5]) {
    assert.throws(
      () => assertDiscountValid({ code: 'ZERO', kind: 'percentage', value, currency: null, startsAt: null, endsAt: null, minimumSubtotalMinor: null, usageLimit: null }),
      (error) => error instanceof DiscountRuleError && error.field === 'value',
    );
  }
});
