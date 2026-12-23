/**
 * Discounts · tests/discount-admin-refusals.test.mjs
 * Why a MERCHANT's discount was refused, in the merchant's language
 * (**B66-005**).
 *
 * Batch 66 migrated the shopper half of this module and dated the other half
 * in one sentence: `DiscountRuleError` is `(field, detail: string)`, and the
 * detail was English written at the throw site — `'A discount with that code
 * already exists.'` So the person CREATING a code read English whatever
 * language they had chosen, on the same screen whose labels were already
 * French, and no catalogue could reach the string to fix it.
 *
 * Three things are pinned here, and the third is the one this batch would
 * otherwise have got wrong:
 *
 *   1. every throw answers with a KEY plus values, and widths, ceilings and
 *      dates are values rather than prose;
 *   2. every key in the union renders in en AND fr, and the French is a
 *      translation rather than the English copied across;
 *   3. **the call sites are asserted, not just the shape** — a refusal that
 *      carries a key the transport drops on the floor is exactly as English on
 *      the screen as it was before (**B69-003**, one batch old).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertDiscountValid,
  DiscountRuleError,
  ruleDetail,
  MAX_CODE_LENGTH,
  MAX_PERCENTAGE,
  MIN_USAGE_LIMIT,
} from '../../../../dist/modules/discounts/domain/index.js';
import { DiscountService } from '../../../../dist/modules/discounts/application/index.js';
import { EN } from '../../../../../../packages/ui/dist/i18n/en.js';
import { FR } from '../../../../../../packages/ui/dist/i18n/fr.js';
import { createTranslator } from '../../../../../../packages/ui/dist/i18n/translate.js';

const NOW = new Date('2026-08-14T12:00:00Z');

const valid = (over = {}) => ({
  code: 'SAVE10',
  kind: 'percentage',
  value: 10,
  currency: null,
  startsAt: null,
  endsAt: null,
  minimumSubtotalMinor: null,
  usageLimit: null,
  ...over,
});

/** Throws and hands back the error, so a test can read its key and values. */
function refusalOf(run) {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof DiscountRuleError, `expected a DiscountRuleError, got ${error}`);
    return error;
  }
  assert.fail('expected a refusal, got none');
}

// --- every branch of the rules ----------------------------------------------

test('every validation branch answers with a catalogue key and its field', () => {
  /**
   * The whole surface in one table, deliberately: the defect this closes was
   * not one bad message, it was eleven of them written one at a time. A new
   * rule added without a key now shows up as a missing row rather than as a
   * sentence nobody notices until a French merchant reports it.
   */
  const cases = [
    [valid({ code: '   ' }), 'code', 'discount.rule.codeRequired', {}],
    [
      valid({ code: 'A'.repeat(MAX_CODE_LENGTH + 1) }),
      'code',
      'discount.rule.codeTooLong',
      { max: MAX_CODE_LENGTH },
    ],
    [valid({ code: 'BAD CODE' }), 'code', 'discount.rule.codeCharacters', {}],
    [valid({ code: '-LEADING' }), 'code', 'discount.rule.codeCharacters', {}],
    [valid({ kind: 'buy-one-get-one' }), 'kind', 'discount.rule.kindRequired', {}],
    [valid({ value: 0 }), 'value', 'discount.rule.valueWhole', {}],
    [valid({ value: -5 }), 'value', 'discount.rule.valueWhole', {}],
    [valid({ value: 10.5 }), 'value', 'discount.rule.valueWhole', {}],
    [
      valid({ value: MAX_PERCENTAGE + 1 }),
      'value',
      'discount.rule.percentageTooHigh',
      { max: MAX_PERCENTAGE },
    ],
    [
      valid({ kind: 'fixed', value: 500, currency: null }),
      'currency',
      'discount.rule.currencyRequired',
      {},
    ],
    [
      valid({ kind: 'fixed', value: 500, currency: 'DOLLARS' }),
      'currency',
      'discount.rule.currencyInvalid',
      {},
    ],
    [
      valid({
        startsAt: new Date('2026-09-01T00:00:00Z'),
        endsAt: new Date('2026-08-01T00:00:00Z'),
      }),
      'endsAt',
      'discount.rule.endBeforeStart',
      {},
    ],
    [
      valid({ minimumSubtotalMinor: -1 }),
      'minimumSubtotalMinor',
      'discount.rule.minimumNegative',
      {},
    ],
    [
      valid({ usageLimit: 0 }),
      'usageLimit',
      'discount.rule.usageLimitWhole',
      { min: MIN_USAGE_LIMIT },
    ],
    [
      valid({ usageLimit: 2.5 }),
      'usageLimit',
      'discount.rule.usageLimitWhole',
      { min: MIN_USAGE_LIMIT },
    ],
    [
      valid({ usageLimit: Number.NaN }),
      'usageLimit',
      'discount.rule.usageLimitWhole',
      { min: MIN_USAGE_LIMIT },
    ],
  ];

  for (const [input, field, reason, params] of cases) {
    const error = refusalOf(() => assertDiscountValid(input));

    assert.equal(error.field, field, `${reason} should mark ${field}`);
    assert.equal(error.reason, reason);
    assert.deepEqual(error.params, params);
    assert.equal(error.status, 422);
  }
});

test('a reason is a key, and the shape is what tells a reviewer prose crept back', () => {
  /**
   * The same guard the shopper half carries. A dotted, spaceless, full-stopless
   * string cannot be an English sentence by accident.
   */
  const error = refusalOf(() => assertDiscountValid(valid({ code: 'BAD CODE' })));

  assert.match(error.reason, /^[a-z]+(\.[a-zA-Z]+)+$/, `${error.reason} looks like prose`);
  assert.ok(!error.reason.includes(' '));
});

test('a valid discount is still valid', () => {
  assert.doesNotThrow(() => assertDiscountValid(valid()));
  assert.doesNotThrow(() => assertDiscountValid(valid({ code: 'save-10' })));
  assert.doesNotThrow(() =>
    assertDiscountValid(valid({ kind: 'fixed', value: 500, currency: 'USD' })),
  );
  assert.doesNotThrow(() =>
    assertDiscountValid(valid({ kind: 'fixed', value: 500, currency: 'usd' })),
  );
  assert.doesNotThrow(() =>
    assertDiscountValid(
      valid({
        startsAt: new Date('2026-08-01T00:00:00Z'),
        endsAt: new Date('2026-09-01T00:00:00Z'),
        minimumSubtotalMinor: 0,
        usageLimit: MIN_USAGE_LIMIT,
      }),
    ),
  );
});

// --- the service's own three -------------------------------------------------

const serviceWith = (rows) =>
  new DiscountService({
    newId: () => 'dsc_new',
    now: () => NOW,
    list: async () => Object.values(rows),
    find: async (id) => rows[id] ?? null,
    findByCode: async (code) => Object.values(rows).find((row) => row.code === code) ?? null,
    insert: async () => {},
    update: async () => {},
    countRedemption: async () => true,
    releaseRedemption: async () => {},
  });

const stored = (over = {}) => ({
  id: 'dsc_1',
  code: 'TENOFF',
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

test('a discount that does not exist refuses with a key', async () => {
  const service = serviceWith({});

  await assert.rejects(
    () => service.get('dsc_nope'),
    (error) =>
      error instanceof DiscountRuleError &&
      error.field === 'id' &&
      error.reason === 'discount.rule.notFound',
  );
});

test('a duplicate code names the code, because that is the thing to change', async () => {
  /**
   * The value is the merchant's OWN string, which is what makes it safe to
   * interpolate into either language (**B58-005**): the platform did not write
   * it, so it is not English being smuggled into a French sentence.
   */
  const service = serviceWith({ dsc_1: stored() });

  await assert.rejects(
    () => service.create(valid({ code: 'tenoff' })),
    (error) => {
      assert.equal(error.reason, 'discount.rule.codeTaken');
      // Normalised, so the message names the code as it is STORED rather than
      // as it was typed — otherwise "tenoff is already in use" sits beside a
      // list showing TENOFF.
      assert.deepEqual(error.params, { code: 'TENOFF' });
      return true;
    },
  );
});

test('reactivating a code that has already ended carries the date it ended', async () => {
  const service = serviceWith({
    dsc_1: stored({ status: 'draft', endsAt: new Date('2026-08-01T00:00:00Z') }),
  });

  await assert.rejects(
    () => service.setStatus('dsc_1', 'active'),
    (error) => {
      assert.equal(error.field, 'status');
      assert.equal(error.reason, 'discount.rule.alreadyEnded');
      assert.deepEqual(error.params, { ends: '2026-08-01' });
      return true;
    },
  );
});

test('a status change that is allowed still happens', async () => {
  const service = serviceWith({ dsc_1: stored({ status: 'draft' }) });
  const next = await service.setStatus('dsc_1', 'active');

  assert.equal(next.status, 'active');
  assert.equal(next.version, 2);
});

// --- what the merchant actually reads ----------------------------------------

/** Every key the union declares, read off the source rather than retyped. */
function declaredRefusals() {
  const source = readSource('../domain/index.ts');
  const union = /export type DiscountRuleRefusal =([\s\S]*?);/.exec(source);
  assert.ok(union, 'the refusal union should be declared in the domain');
  return [...union[1].matchAll(/'(discount\.rule\.[a-zA-Z]+)'/g)].map((match) => match[1]);
}

test('every key in the union renders in BOTH languages', () => {
  /**
   * Not "every key this test happens to throw" — every key the union DECLARES.
   * A member added without a catalogue entry renders as
   * `discount.rule.somethingNew` on a merchant's screen in every language, and
   * a test that only walks the branches it knows about would not see it.
   */
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  const values = { max: 64, min: 1, code: 'TENOFF', ends: '2026-08-01' };

  const keys = declaredRefusals();
  assert.ok(keys.length >= 16, `expected the whole union, found ${keys.length}`);

  for (const key of keys) {
    assert.notEqual(en(key, values), key, `${key} has no English entry`);
    assert.notEqual(fr(key, values), key, `${key} has no French entry`);
    assert.notEqual(fr(key, values), en(key, values), `${key} is not translated, only copied`);
  }
});

test('a rendered refusal interpolates its values in both languages', () => {
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  assert.match(en('discount.rule.codeTooLong', { max: 64 }), /64/);
  assert.match(fr('discount.rule.codeTooLong', { max: 64 }), /64 caractères/);
  assert.match(fr('discount.rule.codeTaken', { code: 'TENOFF' }), /^TENOFF/);
  assert.match(fr('discount.rule.alreadyEnded', { ends: '2026-08-01' }), /2026-08-01/);
  // A missing value stays visible rather than rendering `undefined` at a
  // merchant — the same rule the shopper catalogue keeps.
  assert.match(en('discount.rule.percentageTooHigh', {}), /\{max\}/);
});

test('the operator sentence is not what the merchant reads', () => {
  /**
   * `ruleDetail` exists because an `Error` needs a `message`. It is deliberately
   * lower-case and fragmentary — it reads as a log line, not as copy — so that
   * a screen printing it instead of `t(reason)` looks obviously wrong rather
   * than merely untranslated (**B58-005**).
   */
  const error = refusalOf(() => assertDiscountValid(valid({ code: '' })));

  assert.equal(error.message, ruleDetail('discount.rule.codeRequired', {}));
  assert.ok(!error.message.endsWith('.'), 'a fragment, not a sentence');
  assert.equal(error.message, error.message.toLowerCase(), 'and not capitalised like copy');
});

// --- the call sites, not just the shape (B69-003) ----------------------------

test('no throw in this module still carries an English sentence', () => {
  /**
   * The lesson from one batch ago. Every assertion above would pass with a
   * single throw left un-migrated — they only ask about the branches they
   * name. This asks the SOURCE: every `DiscountRuleError` in the module is
   * constructed with a `discount.rule.*` key as its second argument.
   */
  for (const file of ['../domain/index.ts', '../application/index.ts', '../api/discounts.controller.ts']) {
    const source = readSource(file);
    for (const match of source.matchAll(/new DiscountRuleError\(\s*([^)]*?),\s*([^,)]+)/g)) {
      const second = match[2].trim();
      assert.match(
        second,
        /^'discount\.rule\.[a-zA-Z]+'$/,
        `${file} throws with ${second} — a refusal must name a key, not a sentence`,
      );
    }
  }
});

test('the transport forwards the key and its values', () => {
  /**
   * The other half of the same lesson, and the one that would have made this
   * whole batch cosmetic. `DiscountRuleError` shared an error-handler branch
   * with two other rule errors that send only `detail` — so every key added
   * here would have been dropped between the service and the screen, and the
   * merchant would have gone on reading English while fifteen unit tests
   * passed.
   */
  const main = readSource('../../../main.ts');
  const branch = /if \(name === 'DiscountRuleError'\)[\s\S]*?\n    \}/.exec(main);

  assert.ok(branch, 'DiscountRuleError needs its own branch in the error handler');
  assert.match(branch[0], /rule\.reason/, 'the branch must send the refusal key');
  assert.match(branch[0], /rule\.params/, 'the branch must send its values');
});

test('the screen renders the key rather than the English detail', () => {
  /**
   * §9.24: a refusal migrated on the wire and printed as `detail` on the screen
   * is not migrated. This is the third call site, and the only one a merchant
   * can see.
   */
  const screen = readSource('../../../../../../apps/web/components/DiscountsList.tsx');
  const action = readSource('../../../../../../apps/web/app/actions/discounts.ts');

  assert.match(action, /reason: error\.reason/, 'the action must forward the key');
  assert.match(action, /params: error\.params/, 'and its values');
  assert.match(screen, /t\(result\.reason/, 'the screen must render the key through t()');
});

function readSource(relative) {
  return require('node:fs').readFileSync(new URL(relative, import.meta.url), 'utf8');
}

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
