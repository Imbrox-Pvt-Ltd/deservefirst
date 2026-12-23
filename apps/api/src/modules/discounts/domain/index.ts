/**
 * Discounts · domain/index.ts
 * A discount code, and whether it applies to a basket right now.
 *
 * The rules here are the whole product. A discount that a merchant can create
 * and nothing can evaluate is a list of strings; what makes this real is that
 * `evaluate` answers a question a checkout asks and returns an amount that
 * comes off a total.
 *
 * Three decisions worth stating.
 *
 * **The amount is computed, never stored on the code.** A percentage is a rule,
 * not a number: 10% of a basket is different for every basket, and a stored
 * "amount off" would be right once and wrong afterwards.
 *
 * **Money is minor units throughout, and the rounding is named.** A percentage
 * of 1999 is 199.9 minor units; it rounds DOWN, so the shop never gives away a
 * penny it did not intend and the customer is never charged a fraction.
 *
 * **A refusal says which rule failed.** "That code is not valid" is a dead end
 * for somebody holding a code from an email; "that code ended on 3 August" is
 * something they can act on.
 * Layer: domain (pure).
 */

export type DiscountKind = 'percentage' | 'fixed';

export type DiscountStatus = 'draft' | 'active' | 'archived';

export interface Discount {
  readonly id: string;
  readonly code: string;
  readonly kind: DiscountKind;
  /** Percentage points (1–100) for `percentage`; minor units for `fixed`. */
  readonly value: number;
  readonly status: DiscountStatus;
  readonly currency: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  /** Smallest basket this applies to, in minor units. Null means any. */
  readonly minimumSubtotalMinor: number | null;
  /** How many times it may be used in total. Null means without limit. */
  readonly usageLimit: number | null;
  /** How many times it HAS been used — incremented when an order is placed. */
  readonly usageCount: number;
  readonly version: number;
}

/**
 * Why a merchant's discount was refused, as a catalogue key (**B66-005**).
 *
 * Batch 66 gave the SHOPPER half of this module keys and dated the admin half.
 * This is that half. Every one of these was an English sentence handed to
 * `DiscountRuleError` at the throw site and forwarded to the screen as
 * `detail` — so the merchant creating a code read English whatever language
 * they had chosen, and the catalogue could not reach the string at all.
 *
 * Named per RULE rather than per field, for the same reason the request module
 * is: `code` covers four different problems, and telling a merchant which one
 * they hit is the entire value of the message.
 */
export type DiscountRuleRefusal =
  | 'discount.rule.codeRequired'
  | 'discount.rule.codeTooLong'
  | 'discount.rule.codeCharacters'
  | 'discount.rule.codeTaken'
  | 'discount.rule.kindRequired'
  | 'discount.rule.valueWhole'
  | 'discount.rule.percentageTooHigh'
  | 'discount.rule.currencyRequired'
  | 'discount.rule.currencyInvalid'
  | 'discount.rule.endBeforeStart'
  | 'discount.rule.minimumNegative'
  | 'discount.rule.usageLimitWhole'
  | 'discount.rule.dateUnreadable'
  | 'discount.rule.statusUnknown'
  | 'discount.rule.notFound'
  | 'discount.rule.alreadyEnded';

/**
 * The English fragment a LOG carries for a refusal.
 *
 * Beside the union rather than at the throw site, and this is the point of the
 * shape: an `Error` needs a `message`, and a `message` written at the throw
 * site is exactly the string that reached the merchant before this batch. Here
 * there is one copy, it is plainly labelled as an operator's sentence, and
 * nothing renders it to a person — what a merchant reads is looked up from
 * `reason` in the catalogue (§4.9.4 / **B58-005**).
 */
export function ruleDetail(reason: DiscountRuleRefusal, params: DiscountRefusalParams): string {
  switch (reason) {
    case 'discount.rule.codeRequired':
      return 'the code is empty';
    case 'discount.rule.codeTooLong':
      return `the code is longer than ${String(params.max)} characters`;
    case 'discount.rule.codeCharacters':
      return 'the code holds characters other than letters, digits and hyphens';
    case 'discount.rule.codeTaken':
      return 'another discount already uses that code';
    case 'discount.rule.kindRequired':
      return 'the kind is neither percentage nor fixed';
    case 'discount.rule.valueWhole':
      return 'the value is not a whole number greater than zero';
    case 'discount.rule.percentageTooHigh':
      return `the percentage is above ${String(params.max)}`;
    case 'discount.rule.currencyRequired':
      return 'a fixed amount arrived without a currency';
    case 'discount.rule.currencyInvalid':
      return 'a fixed amount named a currency that is not a three-letter code';
    case 'discount.rule.endBeforeStart':
      return 'the end is not after the start';
    case 'discount.rule.minimumNegative':
      return 'the minimum basket is negative';
    case 'discount.rule.usageLimitWhole':
      return `the usage limit is not a whole number of at least ${String(params.min)}`;
    case 'discount.rule.dateUnreadable':
      return 'a date field held something that is not a date';
    case 'discount.rule.statusUnknown':
      return 'that is not a status a discount can have';
    case 'discount.rule.notFound':
      return 'no discount with that id in this store';
    case 'discount.rule.alreadyEnded':
      return `the code ended on ${String(params.ends)}`;
  }
}

export class DiscountRuleError extends Error {
  readonly status = 422;
  readonly params: DiscountRefusalParams;

  constructor(
    /** Which input to mark on the form. Kept — a key says WHY, not WHERE. */
    readonly field: string,
    /**
     * The rule that failed, as a key (**B66-005**).
     *
     * Required rather than optional, unlike the request module's equivalent —
     * there the parameter was added to an error thrown from dozens of places
     * and had to arrive gradually. This module has fifteen throw sites in two
     * files, so making it mandatory costs one batch and means a throw with no
     * key cannot compile rather than merely being noticed later.
     */
    readonly reason: DiscountRuleRefusal,
    params: DiscountRefusalParams = {},
  ) {
    super(ruleDetail(reason, params));
    this.name = 'DiscountRuleError';
    this.params = params;
  }
}

/**
 * The code a shopper types.
 *
 * Upper-cased and trimmed on the way in, because a code is not case-sensitive
 * to the person reading it off an email — and storing `SAVE10` and `save10` as
 * two codes is a support ticket nobody can resolve.
 */
export function normaliseCode(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * The currency a fixed amount is in.
 *
 * Upper-cased and trimmed on the way in, for the same reason a code is:
 * `usd` and `USD` are the same currency to the shop, and storing them as two
 * spellings made checkout refuse a code the merchant had just created —
 * "That code is in usd, and this basket is in USD."
 */
export function normaliseCurrency(raw: string): string {
  return raw.trim().toUpperCase();
}

/** ISO 4217 alphabetic codes are three letters. Anything else cannot match a basket. */
const ISO_CURRENCY = /^[A-Z]{3}$/;

/** The column's width, named once so the message and the check agree. */
export const MAX_CODE_LENGTH = 64;
export const MAX_PERCENTAGE = 100;
export const MIN_USAGE_LIMIT = 1;

export function assertDiscountValid(input: {
  code: string;
  kind: string;
  value: number;
  currency: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  minimumSubtotalMinor: number | null;
  usageLimit: number | null;
}): void {
  const code = normaliseCode(input.code);
  if (code === '') throw new DiscountRuleError('code', 'discount.rule.codeRequired');
  if (code.length > MAX_CODE_LENGTH) {
    /**
     * The width travels as a VALUE, not baked into the sentence. It is the
     * same reason the shopper half sends `{shortfall}`: the number is the part
     * of the message a merchant acts on, and a catalogue cannot reformat a
     * number that has already been glued into English.
     */
    throw new DiscountRuleError('code', 'discount.rule.codeTooLong', { max: MAX_CODE_LENGTH });
  }
  if (!/^[A-Z0-9][A-Z0-9-]*$/.test(code)) {
    /**
     * Letters, digits and hyphens. A code with a space in it is one a shopper
     * cannot reliably type and a support agent cannot reliably read out.
     */
    throw new DiscountRuleError('code', 'discount.rule.codeCharacters');
  }

  if (input.kind !== 'percentage' && input.kind !== 'fixed') {
    throw new DiscountRuleError('kind', 'discount.rule.kindRequired');
  }

  if (!Number.isInteger(input.value) || input.value <= 0) {
    throw new DiscountRuleError('value', 'discount.rule.valueWhole');
  }
  if (input.kind === 'percentage' && input.value > MAX_PERCENTAGE) {
    throw new DiscountRuleError('value', 'discount.rule.percentageTooHigh', {
      max: MAX_PERCENTAGE,
    });
  }
  if (input.kind === 'fixed' && (!input.currency || input.currency.trim() === '')) {
    /**
     * A fixed amount without a currency is a number nobody can act on — 5 of
     * what? The same pairing rule the catalog lines already enforce.
     */
    throw new DiscountRuleError('currency', 'discount.rule.currencyRequired');
  }
  if (input.kind === 'fixed' && input.currency && !ISO_CURRENCY.test(normaliseCurrency(input.currency))) {
    /**
     * `DOLLARS` is not a currency a basket can be in. Accepting it wrote a
     * code checkout would refuse forever, with a mismatch nobody could fix
     * except by creating the code again.
     */
    throw new DiscountRuleError('currency', 'discount.rule.currencyInvalid');
  }

  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) {
    throw new DiscountRuleError('endsAt', 'discount.rule.endBeforeStart');
  }
  if (input.minimumSubtotalMinor !== null && input.minimumSubtotalMinor < 0) {
    throw new DiscountRuleError('minimumSubtotalMinor', 'discount.rule.minimumNegative');
  }
  if (
    input.usageLimit !== null &&
    (!Number.isInteger(input.usageLimit) || input.usageLimit < MIN_USAGE_LIMIT)
  ) {
    throw new DiscountRuleError('usageLimit', 'discount.rule.usageLimitWhole', {
      min: MIN_USAGE_LIMIT,
    });
  }
}

/**
 * Why a code did not apply, as a catalogue key (**B66-001**).
 *
 * Every one of these used to be an English SENTENCE in the field called
 * `reason` — `'That code is not active.'` — so the only thing a French cart
 * could do with it was print English at a shopper mid-purchase. A key plus
 * values is the same information a machine can translate, and it is what every
 * other refusal on this platform has carried since Batch 28.
 *
 * `notValid` is deliberately shared by "no such code" and "archived": telling
 * them apart would turn the checkout into an oracle for which codes exist.
 */
export type DiscountRefusal =
  | 'discount.notValid'
  | 'discount.notActive'
  | 'discount.notStarted'
  | 'discount.ended'
  | 'discount.usedUp'
  | 'discount.belowMinimum'
  | 'discount.currencyMismatch'
  | 'discount.basketInvalid';

/** Values a catalogue interpolates — dates and amounts as DATA, never prose. */
export type DiscountRefusalParams = Readonly<Record<string, string | number>>;

/** A date as data, in the one format a machine can reformat from. */
function isoDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export type Evaluation =
  | { readonly ok: true; readonly amountMinor: number }
  | {
      readonly ok: false;
      readonly reason: DiscountRefusal;
      readonly params: DiscountRefusalParams;
    };

/**
 * What this code takes off a basket, or why it does not.
 *
 * Returns a REASON rather than throwing, because the caller is a checkout
 * showing a shopper why their code did not work — not a programmer who made a
 * mistake. Every branch names the rule that failed.
 */
export function evaluate(
  discount: Discount,
  input: { subtotalMinor: number; currency: string; at: Date },
): Evaluation {
  if (discount.status !== 'active') {
    return { ok: false, reason: 'discount.notActive', params: {} };
  }
  if (discount.startsAt && input.at < discount.startsAt) {
    /**
     * The date travels as DATA (**B66-001**).
     *
     * It used to be baked into the sentence — `That code starts on
     * 2026-09-01.` — which made the whole string untranslatable and froze the
     * format at ISO for every shopper in the world. As a parameter, the
     * catalogue decides the wording and the renderer can decide the format.
     */
    return {
      ok: false,
      reason: 'discount.notStarted',
      params: { starts: isoDate(discount.startsAt) },
    };
  }
  if (discount.endsAt && input.at >= discount.endsAt) {
    return { ok: false, reason: 'discount.ended', params: { ends: isoDate(discount.endsAt) } };
  }
  if (discount.usageLimit !== null && discount.usageCount >= discount.usageLimit) {
    return { ok: false, reason: 'discount.usedUp', params: {} };
  }
  const basketCurrency = normaliseCurrency(input.currency);

  if (!Number.isInteger(input.subtotalMinor) || input.subtotalMinor < 0) {
    /**
     * A basket is a whole number of minor units, and never negative.
     *
     * A negative subtotal used to come back as a negative amount — 10% of
     * −500 is −50, then the cap at the basket became −500 — which is money
     * moving the wrong way. An unreadable subtotal became `null` on the
     * wire. Neither is a basket a code can price, and inventing zero would
     * hide the caller's mistake as a successful evaluation.
     *
     * Checked after status, so a draft or archived code still answers
     * `notActive` and `evaluateCode` can keep hiding those as `notValid`.
     */
    return { ok: false, reason: 'discount.basketInvalid', params: {} };
  }

  if (
    discount.minimumSubtotalMinor !== null &&
    input.subtotalMinor < discount.minimumSubtotalMinor
  ) {
    /**
     * The shortfall as minor units and the currency beside it, because a
     * shopper's next move is "add £4 more" and a sentence cannot say that
     * without the number.
     */
    return {
      ok: false,
      reason: 'discount.belowMinimum',
      params: {
        minimumMinor: discount.minimumSubtotalMinor,
        shortfallMinor: discount.minimumSubtotalMinor - input.subtotalMinor,
        currency: basketCurrency,
      },
    };
  }
  if (
    discount.kind === 'fixed' &&
    normaliseCurrency(discount.currency ?? '') !== basketCurrency
  ) {
    /**
     * A fixed £5 off a basket priced in dollars is not a conversion this
     * platform is entitled to invent — the same refusal catalog adoption makes.
     *
     * Compared after normalising, so a row stored as `usd` still matches a
     * basket in `USD`. The shopper sees the ISO codes, not the spelling the
     * merchant happened to type.
     */
    return {
      ok: false,
      reason: 'discount.currencyMismatch',
      params: {
        expected: normaliseCurrency(discount.currency ?? ''),
        basket: basketCurrency,
      },
    };
  }

  const amount =
    discount.kind === 'percentage'
      ? // Rounded DOWN: the shop never gives away a penny it did not intend,
        // and the customer is never charged a fraction of one.
        Math.floor((input.subtotalMinor * discount.value) / 100)
      : discount.value;

  /**
   * Never more than the basket. A £20 code on a £5 basket takes £5 off, not
   * £20 — a negative total is not a refund, it is a bug that would reach a
   * payment provider.
   */
  return { ok: true, amountMinor: Math.min(amount, input.subtotalMinor) };
}
