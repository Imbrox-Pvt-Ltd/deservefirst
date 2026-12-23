/**
 * Gift cards · domain/index.ts
 * Money a shop already took, waiting to be spent.
 *
 * `B24-004` recorded Gift cards as a missing product alongside Discounts. It is
 * the harder of the two, and the difference is worth stating plainly: a discount
 * is a RULE that produces an amount, and a gift card is a BALANCE that is spent
 * down. A discount code can be used by a thousand shoppers at once and the shop
 * simply gives away more; a gift card used twice for the same balance is the
 * shop paying twice for money it received once.
 *
 * Four decisions shape this file.
 *
 * **The code is a bearer instrument, so it is stored hashed.** Anybody holding
 * the characters can spend the balance — that is the whole point of a gift card,
 * and it is also why a plaintext column is a different risk from a discount
 * code. A discount code leak costs a promotion; a gift card table leak is
 * cash. The full code is shown exactly once, at creation, and the platform
 * cannot show it again because it no longer knows it. The last four characters
 * are kept in the clear so a merchant can match a card to a customer's email.
 *
 * **The balance never goes below zero, and never above what was issued.** Both
 * directions are guarded here rather than trusted from a caller, because both
 * are money moving in a direction nobody authorised.
 *
 * **Spending is proposed here and committed in the database.** `spend` says what
 * WOULD happen; the repository's conditional UPDATE decides whether it did. Two
 * checkouts redeeming the last £10 at the same instant must not both succeed,
 * and no amount of care in this file can prevent that — only the write can.
 *
 * **An expired card is refused, not silently zeroed.** The balance is still the
 * shop's liability and, in several jurisdictions, still the customer's money;
 * deciding otherwise is a legal question this platform does not get to answer by
 * rounding a column down.
 * Layer: domain (pure).
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type GiftCardStatus = 'active' | 'disabled' | 'used';

export interface GiftCard {
  readonly id: string;
  /**
   * The last four characters, in the clear, for a merchant matching a card to a
   * customer. Never enough to spend with.
   */
  readonly lastFour: string;
  /** SHA-256 of the normalised code. The only form the platform keeps. */
  readonly codeHash: string;
  readonly initialBalanceMinor: number;
  readonly balanceMinor: number;
  readonly currency: string;
  readonly status: GiftCardStatus;
  readonly expiresAt: Date | null;
  /** Who it was issued to, if anybody said. Null is a card sold over a counter. */
  readonly customerId: string | null;
  readonly note: string | null;
  readonly version: number;
}

export class GiftCardRuleError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(detail);
    this.name = 'GiftCardRuleError';
  }
}

/**
 * The alphabet a code is drawn from.
 *
 * No `O`, `0`, `I` or `1`. A gift card is read off a physical card or an email
 * and typed by hand, and those four characters are the ones people get wrong —
 * a support call about a code that "does not work" is usually a zero somebody
 * read as a letter. Removing them costs a little entropy and removes the
 * failure entirely.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 16;

/**
 * A new code, from a cryptographic source.
 *
 * `randomBytes`, not `Math.random`: this is a bearer token worth whatever is
 * loaded onto it, and a predictable sequence would let somebody enumerate
 * other people's cards. The modulo bias across a 32-character alphabet drawn
 * from 256 values is corrected by rejecting the tail rather than ignored,
 * because "close enough" on a money token is not a thing to be relaxed about.
 */
export function generateCode(): string {
  const limit = 256 - (256 % ALPHABET.length);
  let code = '';

  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH)) {
      if (byte >= limit) continue;
      code += ALPHABET[byte % ALPHABET.length];
      if (code.length === CODE_LENGTH) break;
    }
  }

  return code;
}

/**
 * What a shopper typed, made comparable.
 *
 * Spaces and hyphens are stripped because a card is usually printed in groups
 * of four and people type what they see. Upper-cased for the same reason a
 * discount code is.
 */
export function normaliseCode(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

export function hashCode(code: string): string {
  return createHash('sha256').update(normaliseCode(code)).digest('hex');
}

/**
 * Whether these two hashes are the same, in constant time.
 *
 * A plain `===` on a hash leaks how many leading characters matched through
 * timing. That is a thin channel and this is a lookup by hash rather than a
 * scan, so the practical risk is small — but the cost of doing it properly is
 * one function call, and the thing being compared is money.
 */
export function hashesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

/** The four characters kept in the clear, for matching a card to a person. */
export function lastFourOf(code: string): string {
  return normaliseCode(code).slice(-4);
}

export function assertIssuable(input: {
  initialBalanceMinor: number;
  currency: string;
  expiresAt: Date | null;
  note: string | null;
}): void {
  if (!Number.isInteger(input.initialBalanceMinor) || input.initialBalanceMinor <= 0) {
    throw new GiftCardRuleError(
      'initialBalanceMinor',
      'A gift card has to be worth a whole number of minor units, more than zero.',
    );
  }

  /**
   * A ceiling, and it is not arbitrary caution.
   *
   * A gift card is an unsecured bearer instrument: whoever holds the characters
   * can spend it, and a mistyped amount is the shop's loss rather than a
   * correctable invoice. A merchant who genuinely means to issue more than this
   * is doing something a form should not do silently.
   */
  if (input.initialBalanceMinor > 100_000_000) {
    throw new GiftCardRuleError(
      'initialBalanceMinor',
      'That is larger than a gift card can be issued for in one go.',
    );
  }

  if (!/^[A-Za-z]{3}$/.test(input.currency.trim())) {
    throw new GiftCardRuleError('currency', 'A gift card needs the currency it is worth.');
  }

  if (input.note !== null && input.note.length > 500) {
    throw new GiftCardRuleError('note', 'That note is longer than the field it is stored in.');
  }
}

/**
 * Why a card would not pay — as a value, not only as a sentence.
 *
 * **R32.** `reason` is English written for a shopper; `why` is what a theme, a
 * translation or an analytics counter keys off. Without it every caller that
 * wants to treat "expired" differently from "wrong currency" has to match on
 * prose, which breaks the first time somebody improves the wording.
 *
 * `not_valid` is raised by the application rather than here, because a card
 * that does not exist never reaches `spend`.
 */
export type RedemptionRefusal =
  | 'not_valid'
  | 'disabled'
  | 'no_balance'
  | 'expired'
  | 'currency'
  | 'nothing_due';

export type Redemption =
  | { readonly ok: true; readonly amountMinor: number; readonly remainingMinor: number }
  | { readonly ok: false; readonly why: RedemptionRefusal; readonly reason: string };

/**
 * What this card would pay towards an amount due, or why it would not.
 *
 * Returns a reason rather than throwing, for the same purpose `evaluate` does in
 * discounts: the caller is a checkout telling a shopper why their card did not
 * work, not a programmer who made a mistake.
 *
 * A card that cannot cover the whole amount pays what it has. That is the
 * behaviour a customer expects — a £10 card against a £30 basket leaves £20 to
 * pay, not an error — and it is why this returns an amount rather than a
 * boolean.
 */
export function spend(
  card: GiftCard,
  input: { amountDueMinor: number; currency: string; at: Date },
): Redemption {
  if (card.status === 'disabled') {
    return { ok: false, why: 'disabled', reason: 'That gift card has been turned off.' };
  }
  if (card.balanceMinor <= 0) {
    return { ok: false, why: 'no_balance', reason: 'That gift card has no balance left.' };
  }
  if (card.expiresAt && input.at >= card.expiresAt) {
    /**
     * Refused, and the balance is left alone. Whether an expired balance
     * reverts to the shop is a question of local law and the merchant's own
     * terms, not something to settle by zeroing a column.
     */
    return {
      ok: false,
      why: 'expired',
      reason: `That gift card expired on ${card.expiresAt.toISOString().slice(0, 10)}.`,
    };
  }
  if (card.currency !== input.currency) {
    // The same refusal a fixed-amount discount makes: converting would mean
    // inventing a rate this platform is not entitled to invent.
    return {
      ok: false,
      why: 'currency',
      reason: 'That gift card is in a different currency from this order.',
    };
  }
  if (!Number.isInteger(input.amountDueMinor) || input.amountDueMinor <= 0) {
    return { ok: false, why: 'nothing_due', reason: 'There is nothing left to pay on this order.' };
  }

  // Pays what it has, never more than is owed.
  const amount = Math.min(card.balanceMinor, input.amountDueMinor);
  return { ok: true, amountMinor: amount, remainingMinor: card.balanceMinor - amount };
}

/**
 * The balance after a change, refusing anything that would move money in a
 * direction nobody authorised.
 *
 * Used by a merchant adjusting a card by hand. The floor is zero — a negative
 * balance is a debt the shop cannot collect — and the ceiling is what was
 * issued, because topping a card up beyond its face value is issuing a new card
 * without anybody paying for it.
 */
export function adjustedBalance(card: GiftCard, nextMinor: number): number {
  if (!Number.isInteger(nextMinor)) {
    throw new GiftCardRuleError('balanceMinor', 'A balance has to be a whole number of minor units.');
  }
  if (nextMinor < 0) {
    throw new GiftCardRuleError('balanceMinor', 'A gift card cannot be worth less than nothing.');
  }
  if (nextMinor > card.initialBalanceMinor) {
    throw new GiftCardRuleError(
      'balanceMinor',
      'A gift card cannot be worth more than it was issued for. Issue another card instead.',
    );
  }
  return nextMinor;
}

/**
 * What a card's status SHOULD be, given its balance.
 *
 * Derived rather than set, so a spent card cannot sit in the list still looking
 * active. `disabled` is the exception and stays where it is: that is a merchant
 * decision about a card, not a fact about its balance.
 */
export function statusFor(card: { status: GiftCardStatus; balanceMinor: number }): GiftCardStatus {
  if (card.status === 'disabled') return 'disabled';
  return card.balanceMinor <= 0 ? 'used' : 'active';
}

/**
 * Status AFTER a spend has already moved the balance.
 *
 * The remaining figure is the one the deduction produced, not the balance the
 * card held a moment earlier. Deriving `used` from the pre-spend amount is how
 * a partial spend can mark a card spent, and how an emptying spend can leave
 * it looking active.
 */
export function statusAfterDeduction(input: {
  status: GiftCardStatus;
  remainingMinor: number;
}): GiftCardStatus {
  return statusFor({ status: input.status, balanceMinor: input.remainingMinor });
}

// ----------------------------------------------------------- double-entry

/**
 * A gift card is a liability, not a column somebody overwrites.
 *
 * `balance_minor` is a cache of what the journal says. Every movement posts
 * two lines that sum to zero: issuing credits the liability, spending debits
 * it. A balance that cannot be reconstructed from those lines is a card whose
 * history and whose spendable amount have drifted apart — the failure a single
 * column cannot even see.
 */
export type LedgerAccount =
  | 'gift_card_liability'
  | 'issuance'
  | 'redemption'
  | 'refund'
  | 'adjustment';

export type LedgerKind = 'issued' | 'redeemed' | 'refunded' | 'adjusted';

export interface LedgerLine {
  readonly account: LedgerAccount;
  readonly debitMinor: number;
  readonly creditMinor: number;
}

export interface JournalEntry {
  readonly kind: LedgerKind;
  readonly amountMinor: number;
  readonly lines: readonly LedgerLine[];
}

const line = (account: LedgerAccount, debitMinor: number, creditMinor: number): LedgerLine => ({
  account,
  debitMinor,
  creditMinor,
});

const assertPositiveAmount = (amountMinor: number, kind: LedgerKind): void => {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new GiftCardRuleError(
      'amountMinor',
      `A ${kind} journal entry has to move a whole number of minor units, more than zero.`,
    );
  }
};

/** Debits equal credits, and something actually moved. */
export function entryBalances(entry: JournalEntry): boolean {
  const debit = entry.lines.reduce((sum, item) => sum + item.debitMinor, 0);
  const credit = entry.lines.reduce((sum, item) => sum + item.creditMinor, 0);
  return debit === credit && debit === entry.amountMinor && entry.lines.length === 2;
}

/** What the shop still owes on this card, from the liability lines alone. */
export function liabilityBalance(lines: readonly LedgerLine[]): number {
  return lines
    .filter((item) => item.account === 'gift_card_liability')
    .reduce((sum, item) => sum + item.creditMinor - item.debitMinor, 0);
}

export function journalIssue(amountMinor: number): JournalEntry {
  assertPositiveAmount(amountMinor, 'issued');
  return {
    kind: 'issued',
    amountMinor,
    lines: [line('issuance', amountMinor, 0), line('gift_card_liability', 0, amountMinor)],
  };
}

export function journalRedeem(amountMinor: number): JournalEntry {
  assertPositiveAmount(amountMinor, 'redeemed');
  return {
    kind: 'redeemed',
    amountMinor,
    lines: [line('gift_card_liability', amountMinor, 0), line('redemption', 0, amountMinor)],
  };
}

export function journalRefund(amountMinor: number): JournalEntry {
  assertPositiveAmount(amountMinor, 'refunded');
  return {
    kind: 'refunded',
    amountMinor,
    lines: [line('refund', amountMinor, 0), line('gift_card_liability', 0, amountMinor)],
  };
}

/**
 * A merchant correcting a balance. Null when nothing moved, so a no-op save
 * does not write a zero-amount pair the journal would then have to explain.
 */
export function journalAdjust(fromMinor: number, toMinor: number): JournalEntry | null {
  if (!Number.isInteger(fromMinor) || !Number.isInteger(toMinor)) {
    throw new GiftCardRuleError('balanceMinor', 'A balance has to be a whole number of minor units.');
  }
  const delta = toMinor - fromMinor;
  if (delta === 0) return null;
  const amountMinor = Math.abs(delta);
  return {
    kind: 'adjusted',
    amountMinor,
    lines:
      delta < 0
        ? [line('gift_card_liability', amountMinor, 0), line('adjustment', 0, amountMinor)]
        : [line('adjustment', amountMinor, 0), line('gift_card_liability', 0, amountMinor)],
  };
}
