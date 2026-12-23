/**
 * Discounts · tests/discount-refusals.test.mjs
 * Why a code did not apply, in the shopper's language (**B66-001**).
 *
 * `evaluate` returned `{ ok: false, reason: 'That code is not active.' }` — the
 * field named `reason` WAS the English sentence, and two of the branches baked
 * an ISO date into it. So a French shopper mid-purchase could only be shown
 * English, and the format of a date was frozen for every market the shop sells
 * in. This is the same defect Batch 65 closed one module over, on a surface
 * with a harder audience: a merchant can be told to read English, a shopper
 * abandons the basket.
 *
 * Three things are pinned here, and the second is the one that is easy to lose:
 *
 *   1. every branch answers with a KEY plus values, and dates and amounts are
 *      values rather than prose;
 *   2. **unknown and archived still share one answer** — telling them apart
 *      would make the checkout an oracle for which codes exist, and this test
 *      is what stops a later batch "improving" the message;
 *   3. every key resolves in BOTH languages, from the catalogue the checkout
 *      actually renders through.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluate } from '../../../../dist/modules/discounts/domain/index.js';
import { DiscountService } from '../../../../dist/modules/discounts/application/index.js';
import {
  SHOPPER_LOCALES,
  SHOPPER_MESSAGE_KEYS,
  shopperMessage,
} from '../../../../dist/storefront/application/shopper-messages.js';

const AT = new Date('2026-08-14T12:00:00Z');

const discount = (overrides = {}) => ({
  id: 'dsc_1',
  code: 'TENOFF',
  kind: 'percentage',
  value: 10,
  currency: null,
  status: 'active',
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  usageCount: 0,
  minimumSubtotalMinor: null,
  ...overrides,
});

const basket = (overrides = {}) => ({ subtotalMinor: 5000, currency: 'USD', at: AT, ...overrides });

// --- every branch answers with a key ----------------------------------------

test('every refusal branch answers with a catalogue key, never a sentence', () => {
  const cases = [
    [discount({ status: 'draft' }), basket(), 'discount.notActive'],
    [discount({ startsAt: new Date('2026-09-01T00:00:00Z') }), basket(), 'discount.notStarted'],
    [discount({ endsAt: new Date('2026-08-01T00:00:00Z') }), basket(), 'discount.ended'],
    [discount({ usageLimit: 5, usageCount: 5 }), basket(), 'discount.usedUp'],
    [discount({ minimumSubtotalMinor: 9000 }), basket(), 'discount.belowMinimum'],
    [
      discount({ kind: 'fixed', value: 500, currency: 'GBP' }),
      basket(),
      'discount.currencyMismatch',
    ],
    [discount(), basket({ subtotalMinor: -1 }), 'discount.basketInvalid'],
  ];

  for (const [rule, cart, expected] of cases) {
    const result = evaluate(rule, cart);
    assert.equal(result.ok, false);
    assert.equal(result.reason, expected);
    /**
     * The shape of the answer, not only its value: a key is dotted and carries
     * no spaces and no full stop, which is what tells a reviewer at a glance
     * that a sentence has not crept back in.
     */
    assert.ok(/^[a-z]+(\.[a-zA-Z]+)+$/.test(result.reason), `${result.reason} looks like prose`);
    assert.equal(typeof result.params, 'object');
  }
});

test('a date is a value, not a clause inside the sentence', () => {
  const early = evaluate(
    discount({ startsAt: new Date('2026-09-01T00:00:00Z') }),
    basket(),
  );
  assert.deepEqual(early.params, { starts: '2026-09-01' });

  const late = evaluate(discount({ endsAt: new Date('2026-08-01T00:00:00Z') }), basket());
  assert.deepEqual(late.params, { ends: '2026-08-01' });
});

test('a below-minimum refusal carries the SHORTFALL, because that is the next move', () => {
  const result = evaluate(discount({ minimumSubtotalMinor: 9000 }), basket({ subtotalMinor: 5000 }));

  assert.deepEqual(result.params, {
    minimumMinor: 9000,
    shortfallMinor: 4000,
    currency: 'USD',
  });
});

test('a currency mismatch names both currencies as codes', () => {
  const result = evaluate(
    discount({ kind: 'fixed', value: 500, currency: 'GBP' }),
    basket({ currency: 'USD' }),
  );

  assert.deepEqual(result.params, { expected: 'GBP', basket: 'USD' });
});

test('a code that applies still applies, and still caps at the basket', () => {
  assert.deepEqual(evaluate(discount(), basket()), { ok: true, amountMinor: 500 });
  assert.deepEqual(
    evaluate(discount({ kind: 'fixed', value: 9000, currency: 'USD' }), basket({ subtotalMinor: 5000 })),
    { ok: true, amountMinor: 5000 },
  );
});

// --- the existence-hiding rule ----------------------------------------------

const serviceWith = (rows) =>
  new DiscountService({
    findByCode: async (code) => rows[code] ?? null,
    now: () => AT,
    list: async () => ({ nodes: [], pageInfo: {} }),
    findById: async () => null,
    insert: async (row) => row,
    update: async (row) => row,
    newId: () => 'dsc_new',
    emit: async () => {},
  });

test('an unknown code and an ARCHIVED one give the same answer', async () => {
  /**
   * The rule this file exists to protect as much as the keys. If archived had
   * its own message, anybody could type codes at a checkout and learn which
   * ones a shop has ever run — a competitor's price list, one guess at a time.
   * Splitting them is a plausible "improvement" a later batch could make while
   * fixing something else, so it is asserted rather than commented.
   */
  const service = serviceWith({ GONE: { ...discount({ code: 'GONE', status: 'archived' }) } });

  const missing = await service.evaluateCode({ code: 'NOSUCHCODE', subtotalMinor: 5000, currency: 'USD' });
  const archived = await service.evaluateCode({ code: 'GONE', subtotalMinor: 5000, currency: 'USD' });

  assert.equal(missing.reason, 'discount.notValid');
  assert.equal(archived.reason, 'discount.notValid');
  assert.deepEqual(missing.params, archived.params);
});

test('a draft code is also indistinguishable from a missing one', async () => {
  const service = serviceWith({ SOON: { ...discount({ code: 'SOON', status: 'draft' }) } });
  const drafted = await service.evaluateCode({ code: 'SOON', subtotalMinor: 5000, currency: 'USD' });

  assert.equal(drafted.reason, 'discount.notValid');
});

test('the DOMAIN still tells a caller holding the record the truth', async () => {
  /**
   * The hiding belongs at the boundary that takes a typed string, not in the
   * rule itself (**B66-002**). A merchant's own screen holds the discount and
   * asking it "why not?" should not be answered with a fiction — so `evaluate`
   * keeps `notActive`, and only `evaluateCode` collapses it.
   */
  assert.equal(evaluate(discount({ status: 'archived' }), basket()).reason, 'discount.notActive');
});

test('a draft code on a negative basket still looks missing, not merely unpriced', async () => {
  /**
   * Status is decided before the basket. If a negative subtotal answered
   * `basketInvalid` for a draft, typing codes at checkout would learn which
   * ones a shop has saved and not yet published.
   */
  assert.equal(
    evaluate(discount({ status: 'draft' }), basket({ subtotalMinor: -1 })).reason,
    'discount.notActive',
  );

  const service = serviceWith({ SOON: { ...discount({ code: 'SOON', status: 'draft' }) } });
  const drafted = await service.evaluateCode({ code: 'SOON', subtotalMinor: -1, currency: 'USD' });
  const missing = await service.evaluateCode({ code: 'NOSUCHCODE', subtotalMinor: -1, currency: 'USD' });
  assert.equal(drafted.reason, 'discount.notValid');
  assert.equal(missing.reason, 'discount.notValid');
});

// --- what the shopper reads --------------------------------------------------

test('every key the domain can emit renders in BOTH languages', () => {
  /**
   * The checkout is rendered by the platform, not by a theme and not by the
   * admin bundle, so it has its own catalogue — and a key with no entry there
   * renders as `discount.notValid` on a page where somebody is trying to pay.
   */
  const source = readDomainSource();
  const keys = [...new Set([...source.matchAll(/'(discount\.[a-zA-Z]+)'/g)].map((m) => m[1]))];

  assert.ok(keys.length >= 7, `expected the refusal union, found ${keys.length}`);
  assert.deepEqual(
    keys.filter((key) => !SHOPPER_MESSAGE_KEYS.includes(key)),
    [],
    'these refusal keys have no entry in the shopper catalogue',
  );

  for (const key of keys) {
    for (const locale of SHOPPER_LOCALES) {
      assert.notEqual(shopperMessage(locale, key, {}), key, `${key} has no ${locale} entry`);
    }
    assert.notEqual(
      shopperMessage('fr', key, { starts: 'X', ends: 'X', shortfall: 'X', expected: 'X', basket: 'X' }),
      shopperMessage('en', key, { starts: 'X', ends: 'X', shortfall: 'X', expected: 'X', basket: 'X' }),
      `${key} is not translated, only copied`,
    );
  }
});

test('the shopper catalogue walks fr-CA → fr → en', () => {
  assert.match(shopperMessage('fr-CA', 'discount.notValid', {}), /pas valide/);
  assert.match(shopperMessage('fr', 'discount.notValid', {}), /pas valide/);
  assert.match(shopperMessage('en', 'discount.notValid', {}), /not valid/);
  // A language nobody wrote falls back rather than showing a key.
  assert.match(shopperMessage('de-DE', 'discount.notValid', {}), /not valid/);
});

test('values are interpolated, and a missing one stays visible', () => {
  assert.equal(
    shopperMessage('fr-CA', 'discount.notStarted', { starts: '2026-09-01' }),
    'Ce code commence le 2026-09-01.',
  );
  assert.equal(
    shopperMessage('en', 'discount.belowMinimum', { shortfall: '$40.00' }),
    'Add $40.00 more to use this code.',
  );
  // `Add {shortfall} more` on a page is a bug somebody reports; `Add undefined
  // more` is a bug somebody ships.
  assert.match(shopperMessage('en', 'discount.belowMinimum', {}), /\{shortfall\}/);
});

test('an unmigrated refusal renders its own words rather than a raw key', () => {
  /**
   * Gift cards travel the same path and have not been migrated — their code is
   * `gift_card.expired` and their words are English. Printing the key at
   * somebody mid-purchase would be worse than the sentence they get today, so
   * the fallback is the honest migration path.
   */
  assert.equal(
    shopperMessage('fr-CA', 'gift_card.expired', {}, 'That gift card has expired.'),
    'That gift card has expired.',
  );
});

/** The domain file's text, for the key sweep above. */
function readDomainSource() {
  const url = new URL('../domain/index.ts', import.meta.url);
  return require('node:fs').readFileSync(url, 'utf8');
}

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
