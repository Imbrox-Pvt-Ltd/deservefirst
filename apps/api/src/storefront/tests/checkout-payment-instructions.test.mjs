/**
 * Storefront · tests/checkout-payment-instructions.test.mjs
 * The amount a customer is told to have ready is the amount they will pay.
 *
 * **B33-002.** A merchant writes payment instructions once — "Please have
 * {{ amount }} ready for the courier" — and `instructionsFor` in the payments
 * domain substitutes the figure, so nobody has to keep a number in step with
 * their own prices. The confirmation page called it. The payment CHOOSER on the
 * checkout page did not: it passed the stored column straight through, so a
 * shopper picking cash on delivery was shown the literal text
 *
 *     Please have {{ amount }} ready for the courier.
 *
 * Found by driving a real checkout rather than by reading, because the raw
 * template is valid text and renders without complaint.
 *
 * The fix is not only the substitution. The page was computing the payable
 * total for its own Total row while the instructions carried a separate number,
 * and two computations of one amount is B25-006's exact shape — money shown
 * that is not money charged. There is one `payableMinor` now, and both use it.
 *
 * These tests pin the property that matters: **the figure in the instruction
 * equals the figure on the Total row, or there is no figure at all.**
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  renderCheckoutPage,
  renderOrderConfirmationPage,
} from '../../../dist/storefront/application/checkout-page.js';
import { SqlStorefrontCheckout } from '../../../dist/storefront/infrastructure/storefront-checkout.js';
import { instructionsFor } from '../../../dist/modules/payments/domain/index.js';

/** A view with everything a placed-ready checkout has, overridable per test. */
const viewWith = (overrides = {}) => ({
  token: 't1',
  currency: 'USD',
  lines: [{ title: 'Linen Shirt', quantity: 1, unitPriceMinor: 4500 }],
  subtotalMinor: 4500,
  discountCode: null,
  discountMinor: 0,
  email: 'buyer@example.test',
  address: { line1: '1 Test St' },
  rates: [{ code: 'standard', name: 'Standard delivery', description: '2–3 days', totalMinor: 499 }],
  chosenRateCode: 'standard',
  methods: [{ id: 'opm_cod', name: 'Cash on delivery', instructions: 'Please have $49.99 ready.' }],
  chosenMethodId: 'opm_cod',
  taxMinor: 0,
  payableMinor: 4999,
  // No gift card by default: these tests are about the instruction, and the
  // Total row must still equal what is payable when nothing has pre-paid it.
  giftCardLastFour: null,
  giftCardMinor: 0,
  missing: [],
  placedReference: null,
  error: null,
  ...overrides,
});

/** Every `$n.nn` the page renders, in order. */
const amountsIn = (html) => [...html.matchAll(/\$[\d,]+\.\d{2}/g)].map((match) => match[0]);

test('no rendered instruction ever contains an unsubstituted placeholder', () => {
  /**
   * The regression itself, stated as the property rather than as the one string
   * that happened to show it. Any `{{ … }}` reaching a shopper is a template
   * nobody filled in.
   */
  const html = renderCheckoutPage(viewWith());
  assert.ok(!/\{\{/.test(html), html.slice(html.indexOf('{{') - 80, html.indexOf('{{') + 80));
});

test('the instruction’s amount is the same amount as the Total row', () => {
  const html = renderCheckoutPage(viewWith());

  assert.match(html, /Total/);
  assert.ok(html.includes('$49.99'), amountsIn(html).join(' '));
  // The instruction carries it too — one value, rendered twice.
  assert.match(html, /Please have \$49\.99 ready\./);
});

test('the Total row comes from payableMinor, not from a second sum', () => {
  /**
   * Handed a payable that disagrees with the parts, the page must show the
   * payable — because that is the number the instructions were built from and
   * the number the order will be placed for. A page that re-adds the parts here
   * would silently disagree with the instruction beside it, which is the whole
   * defect this file exists for.
   */
  const html = renderCheckoutPage(viewWith({ payableMinor: 12345 }));
  assert.match(html, /\$123\.45/, amountsIn(html).join(' '));
});

test('a gift card leaves the ORDER total alone and adds what is left to pay', () => {
  /**
   * The Batch 36 distinction, pinned because it is the one somebody will
   * "simplify" later: a gift card is a **payment**, not a price cut. The order
   * is still for $49.99 — that is what was sold, and what the tax was worked
   * out on — and $20.00 of it is already paid for, leaving $29.99.
   *
   * Showing a reduced Total instead would misstate what the shop sold and leave
   * a customer unable to reconcile the two figures on their own receipt.
   */
  const html = renderCheckoutPage(
    viewWith({ payableMinor: 2999, giftCardMinor: 2000, giftCardLastFour: '46V5' }),
  );

  assert.match(html, /<span>Total<\/span>\s*<span>\$49\.99<\/span>/, html.slice(0, 200));
  assert.match(html, /Gift card — •••• 46V5[\s\S]*?−\$20\.00/);
  assert.match(html, /Left to pay<\/span>\s*<span>\$29\.99<\/span>/);
});

test('no gift card means no gift-card row and no second total', () => {
  // The rows are conditional: an "Amount due" identical to the Total above it
  // is noise on the page every shopper without a card sees.
  const html = renderCheckoutPage(viewWith());
  assert.ok(!html.includes('Left to pay'), html);
  assert.ok(!/Gift card —/.test(html));
});

// ------------------------------------- the confirmation, where it came back

/**
 * **B36-002.** The same defect as B33-002, one page along.
 *
 * The checkout was fixed to show what is owed; the CONFIRMATION was still
 * telling a customer to have the order's total ready for the courier while a
 * gift card had already paid part of it. Found by placing a real order and
 * reading the receipt — the page is valid HTML and renders a true number, it is
 * just not the number the customer owes.
 *
 * The receipt is also the document somebody argues from later, which is why the
 * card gets a row rather than only being subtracted.
 */
const placedWith = (overrides = {}) => ({
  reference: 'ORD-0011',
  email: 'buyer@example.test',
  totalMinor: 4999,
  giftCardMinor: 0,
  amountDueMinor: 4999,
  currency: 'USD',
  instructions: 'Please have $49.99 ready for the courier.',
  paid: false,
  ...overrides,
});

test('the receipt tells the customer what is OWED, not the order total', () => {
  const html = renderOrderConfirmationPage(
    placedWith({
      giftCardMinor: 2000,
      amountDueMinor: 2999,
      instructions: 'Please have $29.99 ready for the courier.',
    }),
  );

  assert.match(html, /<span>Total<\/span>\s*<span>\$49\.99<\/span>/);
  assert.match(html, /Paid by gift card<\/span>\s*<span>−\$20\.00<\/span>/);
  assert.match(html, /Left to pay<\/span>\s*<span>\$29\.99<\/span>/);
  assert.match(html, /Please have \$29\.99 ready for the courier\./);
  assert.ok(!html.includes('$49.99 ready'), 'the total must not be presented as the amount to hand over');
});

test('a receipt with no gift card gains no extra rows', () => {
  const html = renderOrderConfirmationPage(placedWith());
  assert.ok(!html.includes('Paid by gift card'));
  assert.ok(!html.includes('Left to pay'));
  assert.match(html, /<span>Total<\/span>\s*<span>\$49\.99<\/span>/);
});

test('the receipt figures reconcile: total − gift card = left to pay', () => {
  /**
   * Stated as arithmetic rather than as three fixed strings, because the way
   * this breaks is one of the three moving independently of the others.
   */
  const html = renderOrderConfirmationPage(
    placedWith({ totalMinor: 12345, giftCardMinor: 5000, amountDueMinor: 7345, instructions: null }),
  );

  const [total, card, due] = [...html.matchAll(/<span>(?:Total|Paid by gift card|Left to pay)<\/span>\s*<span>−?(\$[\d,]+\.\d\d)<\/span>/g)]
    .map((match) => Number(match[1].replace(/[$,]/g, '')) * 100);

  assert.equal(Math.round(total - card), Math.round(due));
});

test('no Total is shown while the payable is unknown', () => {
  /**
   * A "total" missing its delivery or its tax is a number a customer would be
   * told to have ready and then charged differently.
   */
  const html = renderCheckoutPage(viewWith({ payableMinor: null, chosenRateCode: null, taxMinor: null }));
  assert.ok(!/class="row total"/.test(html), html);
});

test('the substitution rule itself still lives in the payments domain', () => {
  /**
   * The storefront calls it rather than reimplementing it. A second copy of
   * this regex is how the chooser and the confirmation start disagreeing again.
   */
  assert.equal(
    instructionsFor({ instructions: 'Send {{ amount }} now.' }, { formatted: '$10.00' }),
    'Send $10.00 now.',
  );
  assert.equal(
    instructionsFor({ instructions: '{{amount}} and {{ amount }}.' }, { formatted: '£1' }),
    '£1 and £1.',
  );
});

// --------------------------------------------- the builder, where the bug was

/**
 * The view builder with just enough around it.
 *
 * These tests have to reach `view()` rather than the page, because the page was
 * never wrong — it faithfully rendered a string that had already lost its
 * amount. Asserting only on the renderer is how this regression would come back
 * unseen, and it is what the first version of this file did.
 */
const builderFor = ({ instructions, chosenRate, taxDetermined }) => {
  const checkout = {
    id: 'c1',
    currency: 'USD',
    email: 'buyer@example.test',
    lines: [{ variantId: 'v1', quantity: 1, unitPriceMinor: 4500 }],
    // A complete address, because `readyToPlace` reads every field of one.
    shippingAddress: { name: 'B33 Two', line1: '1 Test St', city: 'Portland', countryCode: 'US' },
    chosenRate: chosenRate ? { code: 'standard' } : null,
    tax: taxDetermined ? { determined: true, amountMinor: 0 } : { determined: false, amountMinor: 0 },
    paymentProviderId: 'opm_cod',
    discount: null,
    status: 'open',
  };

  const offering = {
    lineDetails: async () => [{ variantId: 'v1', title: 'Linen Shirt' }],
    methods: async () => [
      { id: 'opm_cod', name: 'Cash on delivery', active: true, instructions },
    ],
    rates: async () => [],
    requestForCart: async () => null,
  };

  const built = new SqlStorefrontCheckout(
    { byToken: async () => checkout },
    { totalFor: async () => 4999, byCheckout: async () => null },
    offering,
  );
  // `ratesFor` is private on the class; the rate list it produces is what the
  // view uses, so it is stubbed at that seam rather than through the offering.
  /**
   * `ratesFor` turns configured offline rates into offers, which needs the
   * whole delivery module. The rate LIST is the only part this file cares
   * about, so it is stubbed at that seam — the amount arithmetic under test
   * happens after it.
   */
  built.ratesFor = async () => [
    { code: 'standard', name: 'Standard delivery', description: '', totalMinor: 499 },
  ];
  return built;
};

test('the builder substitutes the amount into a method’s instructions', async () => {
  const view = await builderFor({
    instructions: 'Please have {{ amount }} ready for the courier.',
    chosenRate: true,
    taxDetermined: true,
  }).view('t1');

  assert.equal(view.payableMinor, 4999, 'subtotal 4500 + delivery 499');
  assert.equal(view.methods[0].instructions, 'Please have $49.99 ready for the courier.');
  assert.ok(!/\{\{/.test(view.methods[0].instructions ?? ''), view.methods[0].instructions);
});

test('before a total exists the amount sentence is withheld, not guessed', async () => {
  const view = await builderFor({
    instructions: 'Pay the courier. Please have {{ amount }} ready.',
    chosenRate: false,
    taxDetermined: false,
  }).view('t1');

  assert.equal(view.payableMinor, null);
  // The sentence that stands on its own survives; the one needing a number goes.
  assert.equal(view.methods[0].instructions, 'Pay the courier.');
});

test('an instruction that is nothing but the amount becomes no instruction', async () => {
  const view = await builderFor({
    instructions: 'Have {{ amount }} ready.',
    chosenRate: false,
    taxDetermined: false,
  }).view('t1');

  // Null rather than an empty line under the method's name.
  assert.equal(view.methods[0].instructions, null);
});
