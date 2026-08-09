/**
 * Checkout · tests/checkout.test.mjs
 * The last gate before money moves.
 *
 * Everything here is about charging the right amount to somebody who agreed to
 * it. The failures that matter are not crashes — they are totals that look
 * plausible and are wrong: a delivery price that changed after it was quoted, a
 * tax figure nobody calculated, a payment method that stopped working between
 * being chosen and being used.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertPlaceable,
  CheckoutNotPlaceableError,
  readyToPlace,
  StaleQuoteError,
  subtotalOf,
  TAX_NOT_DETERMINED,
  totalsFor,
  TotalsError,
} from '../../../../dist/modules/checkout/domain/index.js';

const address = (overrides = {}) => ({
  name: 'Ada Lovelace',
  line1: '12 Mill Lane',
  city: 'Leeds',
  postalCode: 'LS1 1AA',
  countryCode: 'GB',
  ...overrides,
});

const provider = (overrides = {}) => ({
  id: 'pp_cod',
  appId: 'platform',
  name: 'Cash on delivery',
  methodKinds: ['offline'],
  currencies: [],
  countries: [],
  sessionUrl: null,
  testMode: false,
  active: true,
  ...overrides,
});

const checkout = (overrides = {}) => ({
  id: 'chk_1',
  status: 'open',
  currency: 'GBP',
  lines: [{ variantId: 'v1', quantity: 2, unitPriceMinor: 1500 }],
  email: 'ada@example.com',
  shippingAddress: address(),
  chosenRate: { code: 'standard', name: 'Standard', totalMinor: 499, phoneRequired: false },
  paymentProviderId: 'pp_cod',
  tax: { determined: true, amountMinor: 600, source: 'manual' },
  discount: null,
  ...overrides,
});

const context = (overrides = {}) => ({
  availableRates: [{ code: 'standard', totalMinor: 499 }],
  provider: provider(),
  discount: null,
  ...overrides,
});

/** `assert.throws` does not hand back the error, and these assert on its fields. */
function thrown(fn) {
  try {
    fn();
  } catch (error) {
    return error;
  }
  assert.fail('expected this to be refused');
}

// ------------------------------------------------------------------- totals

test('a total is the sum of its parts, every time', async () => {
  /**
   * Summed rather than stored. A total held separately can disagree with its
   * own lines, and the disagreement is only ever found by a customer being
   * charged the wrong amount.
   */
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 2, unitPriceMinor: 1500 }],
    shippingMinor: 499,
    tax: { determined: true, amountMinor: 600, source: 'manual' },
    currency: 'gbp',
  });

  assert.equal(totals.subtotalMinor, 3000);
  assert.equal(totals.totalMinor, 3000 + 499 + 600);
  assert.equal(totals.currency, 'GBP');
});

test('undetermined tax is not zero tax', async () => {
  /**
   * The decision this file turns on. A silent zero is a total that looks
   * complete, gets charged, and leaves the merchant owing money they never
   * collected — in most jurisdictions, on most sales.
   */
  assert.throws(
    () =>
      totalsFor({
        lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 1000 }],
        shippingMinor: 0,
        tax: TAX_NOT_DETERMINED,
        currency: 'GBP',
      }),
    TotalsError,
  );
});

test('a store that genuinely owes no tax says so, and that is different', async () => {
  /**
   * A decision somebody made, rather than one nobody made.
   */
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 1000 }],
    shippingMinor: 0,
    tax: { determined: true, amountMinor: 0, source: 'not applicable' },
    currency: 'GBP',
  });
  assert.equal(totals.totalMinor, 1000);
});

test('no delivery method means no total, not a total without delivery', async () => {
  assert.throws(
    () =>
      totalsFor({
        lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 1000 }],
        shippingMinor: null,
        tax: { determined: true, amountMinor: 0, source: 'x' },
        currency: 'GBP',
      }),
    TotalsError,
  );
});

test('money that cannot be charged is refused', async () => {
  /**
   * Fractional minor units are how £10.00 becomes £9.999999, and the place it
   * surfaces is a provider refusing an amount that does not match what was
   * authorised.
   */
  for (const price of [10.5, -100, Number.NaN]) {
    assert.throws(() => subtotalOf([{ variantId: 'v1', quantity: 1, unitPriceMinor: price }]), TotalsError);
  }
});

test('a basket nobody could have assembled is refused', async () => {
  for (const quantity of [0, -1, 1.5]) {
    assert.throws(() => subtotalOf([{ variantId: 'v1', quantity, unitPriceMinor: 100 }]), TotalsError);
  }
});

// ------------------------------------------------------- what is still missing

test('what is missing is named, not counted', async () => {
  /**
   * The customer is looking at a button that will not work. "The form is
   * incomplete" does not tell them which field to fill in.
   */
  const missing = readyToPlace(
    checkout({ email: null, shippingAddress: null, chosenRate: null, paymentProviderId: null, tax: TAX_NOT_DETERMINED }),
  );
  assert.deepEqual(missing, ['email', 'shipping_address', 'shipping_rate', 'tax', 'payment_method']);
});

test('a complete checkout is missing nothing', async () => {
  assert.deepEqual(readyToPlace(checkout()), []);
});

test('an empty basket is not a checkout', async () => {
  assert.ok(readyToPlace(checkout({ lines: [] })).includes('lines'));
});

test('a phone number is asked for only when the method needs one', async () => {
  /**
   * Collection means somebody rings. Demanding a number for every delivery
   * would collect personal data with no use for it.
   */
  const collect = { code: 'pickup', name: 'Collect', totalMinor: 0, phoneRequired: true };

  assert.ok(readyToPlace(checkout({ chosenRate: collect })).includes('phone'));
  assert.ok(
    !readyToPlace(checkout({ chosenRate: collect, shippingAddress: address({ phone: '0113 496 0000' }) }))
      .includes('phone'),
  );
  assert.ok(!readyToPlace(checkout()).includes('phone'), 'delivery does not ask');
});

test('an address missing a line nobody can deliver to is incomplete', async () => {
  for (const broken of [{ name: '' }, { line1: '  ' }, { city: '' }, { countryCode: 'GBR' }]) {
    assert.ok(
      readyToPlace(checkout({ shippingAddress: address(broken) })).includes('shipping_address'),
      JSON.stringify(broken),
    );
  }
});

test('a postcode format is not ours to judge', async () => {
  /**
   * Formats differ by country and several have none. A regular expression that
   * is wrong about somebody's address stops them buying.
   */
  assert.deepEqual(readyToPlace(checkout({ shippingAddress: address({ postalCode: '???' }) })), []);
});

// -------------------------------------------------------------- stale quotes

test('a delivery price that changed is refused, not silently applied', async () => {
  /**
   * The customer was quoted £4.99. Charging them £6.99 because the merchant
   * changed it since is charging a number they never saw.
   */
  const error = thrown(() =>
    assertPlaceable(checkout(), context({ availableRates: [{ code: 'standard', totalMinor: 699 }] })),
  );
  assert.ok(error instanceof StaleQuoteError);
  assert.equal(error.what, 'shipping_rate');
  assert.match(error.message, /price .* has changed/);
});

test('a delivery method that no longer exists is refused', async () => {
  assert.throws(
    () => assertPlaceable(checkout(), context({ availableRates: [] })),
    StaleQuoteError,
  );
});

test('a payment method deactivated since it was chosen cannot take money', async () => {
  /**
   * Between choosing and pressing pay, a merchant turns the provider off or an
   * app is uninstalled. Trusting the earlier answer opens a session against a
   * provider that cannot complete it — and the customer finds out after
   * committing.
   */
  const error = thrown(() =>
    assertPlaceable(checkout(), context({ provider: provider({ active: false }) })),
  );
  assert.ok(error instanceof StaleQuoteError);
  assert.equal(error.what, 'payment_method');
});

test('a provider that stopped taking this currency is refused', async () => {
  assert.throws(
    () => assertPlaceable(checkout(), context({ provider: provider({ currencies: ['EUR'] }) })),
    StaleQuoteError,
  );
});

test('a checkout already placed cannot be placed again', async () => {
  /**
   * A double-submitted form, or a customer pressing back and paying twice.
   */
  assert.throws(() => assertPlaceable(checkout({ status: 'placed' }), context()), StaleQuoteError);
});

test('an incomplete checkout is refused before anything is quoted', async () => {
  const error = thrown(() => assertPlaceable(checkout({ email: null }), context()));
  assert.ok(error instanceof CheckoutNotPlaceableError);
  assert.deepEqual(error.missing, ['email']);
});

test('a complete, current checkout returns what will be charged', async () => {
  const totals = assertPlaceable(checkout(), context());
  assert.equal(totals.subtotalMinor, 3000);
  assert.equal(totals.shippingMinor, 499);
  assert.equal(totals.taxMinor, 600);
  assert.equal(totals.totalMinor, 4099);
});

// ------------------------------------------------------------ discount codes

/**
 * A discount is money, so these are about money going the wrong way.
 *
 * It comes off the GOODS, before delivery and tax — a code that quietly made
 * delivery free would be a different product — and it is clamped here rather
 * than trusted from the caller, because this is the last place that can stop a
 * negative total reaching a payment provider.
 */
test('a discount comes off the goods, before delivery and tax', () => {
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 2, unitPriceMinor: 1000 }],
    shippingMinor: 500,
    tax: { determined: true, amountMinor: 100, source: 'flat' },
    currency: 'USD',
    discountMinor: 200,
  });

  assert.equal(totals.subtotalMinor, 2000);
  assert.equal(totals.discountMinor, 200);
  assert.equal(totals.totalMinor, 2000 - 200 + 500 + 100);
});

test('a discount larger than the basket is clamped to the basket', () => {
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 500 }],
    shippingMinor: 300,
    tax: { determined: true, amountMinor: 0, source: 'not applicable' },
    currency: 'USD',
    discountMinor: 2000,
  });

  assert.equal(totals.discountMinor, 500, 'never more than the goods are worth');
  // Delivery is still charged: the code discounts what was bought, not the van.
  assert.equal(totals.totalMinor, 300);
});

test('a negative discount cannot inflate a total', () => {
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 500 }],
    shippingMinor: 0,
    tax: { determined: true, amountMinor: 0, source: 'not applicable' },
    currency: 'USD',
    discountMinor: -1000,
  });

  assert.equal(totals.discountMinor, 0);
  assert.equal(totals.totalMinor, 500);
});

test('no discount leaves the total exactly as it was', () => {
  const totals = totalsFor({
    lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 500 }],
    shippingMinor: 250,
    tax: { determined: true, amountMinor: 50, source: 'flat' },
    currency: 'USD',
  });

  assert.equal(totals.discountMinor, 0);
  assert.equal(totals.totalMinor, 800);
});

// ------------------------------------------- the discount, at the last gate

/**
 * These exist because the ones above did not.
 *
 * `totalsFor` was tested with a discount and `assertPlaceable` was tested with
 * a checkout, but nothing ever put a DISCOUNTED checkout through the gate — so
 * `assertPlaceable` called `totalsFor` without the discount and every test
 * still passed. The shopper saw a reduced total on the page and would have been
 * charged the full one. A test that crosses the two layers is the only kind
 * that could have failed.
 */

test('a discount on the checkout reaches the total that will be charged', () => {
  const totals = assertPlaceable(
    checkout({ discount: { code: 'SAVE10', amountMinor: 300 } }),
    context({ discount: { id: 'd1', code: 'SAVE10', amountMinor: 300 } }),
  );

  assert.equal(totals.discountMinor, 300);
  // 3000 goods − 300 discount + 499 delivery + 600 tax.
  assert.equal(totals.totalMinor, 3799, 'the amount charged must be the amount displayed');
});

test('a code that no longer applies refuses instead of quietly charging full price', () => {
  /**
   * The tempting alternative is to drop the discount and place the order at the
   * higher total. That is the same failure as the bug, arrived at deliberately:
   * the customer pressed pay on a number they were shown.
   */
  const error = thrown(() =>
    assertPlaceable(
      checkout({ discount: { code: 'SAVE10', amountMinor: 300 } }),
      context({ discount: null }),
    ),
  );

  assert.ok(error instanceof StaleQuoteError);
  assert.equal(error.what, 'discount');
  assert.equal(error.status, 409);
});

test('a discount whose amount has changed since it was quoted is refused', () => {
  const error = thrown(() =>
    assertPlaceable(
      checkout({ discount: { code: 'SAVE10', amountMinor: 300 } }),
      context({ discount: { id: 'd1', code: 'SAVE10', amountMinor: 250 } }),
    ),
  );

  assert.ok(error instanceof StaleQuoteError);
  assert.equal(error.what, 'discount');
});

test('a bigger discount than was quoted is refused too, not silently granted', () => {
  // Generosity is still a total nobody agreed to, and the same rule the
  // delivery price follows.
  const error = thrown(() =>
    assertPlaceable(
      checkout({ discount: { code: 'SAVE10', amountMinor: 300 } }),
      context({ discount: { id: 'd1', code: 'SAVE10', amountMinor: 900 } }),
    ),
  );

  assert.ok(error instanceof StaleQuoteError);
});

test('a checkout with no code is unaffected by any of this', () => {
  const totals = assertPlaceable(checkout(), context());
  assert.equal(totals.discountMinor, 0);
  assert.equal(totals.totalMinor, 4099);
});
