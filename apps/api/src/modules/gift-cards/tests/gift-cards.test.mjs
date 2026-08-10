/**
 * Gift cards · tests/gift-cards.test.mjs
 * A balance the shop already took payment for.
 *
 * The tests that matter here are not the ones about creating a card. They are
 * the ones about a card being worth more than it should be, or being spendable
 * by somebody who only read the database — because a gift card is cash, and
 * both of those are the shop paying twice for money it received once.
 *
 * The one to read first is the storage test. A discount code in a leaked table
 * costs a promotion; a gift card code in a leaked table IS the money.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  adjustedBalance,
  assertIssuable,
  generateCode,
  GiftCardRuleError,
  hashCode,
  hashesMatch,
  lastFourOf,
  normaliseCode,
  spend,
  statusFor,
} from '../../../../dist/modules/gift-cards/domain/index.js';

/**
 * The `over` spread is not decoration — it was declared and then never applied,
 * so `card({ status: 'disabled' })` quietly returned an ACTIVE card. Nothing
 * depended on it yet, which is exactly why it was worth fixing before something
 * did: a fixture that ignores its overrides turns every test written against it
 * into one that passes without testing anything.
 */
const card = (over = {}) => ({
  id: 'gc1',
  lastFour: 'K7Q2',
  codeHash: hashCode('ABCDEFGHJKLMK7Q2'),
  initialBalanceMinor: 5000,
  balanceMinor: 5000,
  currency: 'GBP',
  status: 'active',
  expiresAt: null,
  customerId: null,
  note: null,
  version: 1,
  ...over,
});

// ------------------------------------------------------ the code is the money

test('the platform never stores enough to spend a card', () => {
  /**
   * The decision this module turns on. Anybody holding the characters can spend
   * the balance, so the characters are not kept: only a hash, and the last four
   * so a merchant can match a card to a customer's email.
   */
  const code = 'ABCD-EFGH-JKLM-K7Q2';
  const stored = { codeHash: hashCode(code), lastFour: lastFourOf(code) };

  assert.equal(stored.lastFour, 'K7Q2');
  assert.ok(!stored.codeHash.includes('ABCD'), 'the hash must not carry the code');
  assert.equal(stored.codeHash.length, 64, 'sha-256, hex');
  assert.ok(
    !JSON.stringify(stored).includes('EFGH'),
    'nothing a leaked row holds may be enough to spend with',
  );
});

test('a code is compared by hash, and a near-miss does not match', () => {
  assert.ok(hashesMatch(hashCode('ABCDEFGHJKLMK7Q2'), hashCode('abcd-efgh-jklm-k7q2')));
  assert.ok(!hashesMatch(hashCode('ABCDEFGHJKLMK7Q3'), hashCode('ABCDEFGHJKLMK7Q2')));
  // A malformed stored value must refuse rather than throw on a shopper's input.
  assert.ok(!hashesMatch('', hashCode('ABCDEFGHJKLMK7Q2')));
});

test('spaces and hyphens are how people type a printed card', () => {
  assert.equal(normaliseCode(' abcd-efgh jklm-k7q2 '), 'ABCDEFGHJKLMK7Q2');
});

test('a generated code avoids the characters people misread', () => {
  /**
   * O/0 and I/1 are the support call: a code that "does not work" is usually a
   * zero somebody read as a letter. Removing them costs entropy worth having.
   */
  for (let i = 0; i < 50; i += 1) {
    const code = generateCode();
    assert.equal(code.length, 16);
    assert.ok(!/[OI01]/.test(code), code);
    assert.match(code, /^[A-HJ-NP-Z2-9]+$/);
  }
});

test('two generated codes are not the same', () => {
  const seen = new Set(Array.from({ length: 200 }, () => generateCode()));
  assert.equal(seen.size, 200, 'a predictable code lets somebody enumerate other people’s money');
});

// --------------------------------------------------------------- what it pays

test('a card pays what is owed when it can cover it', () => {
  const result = spend(card(), { amountDueMinor: 3000, currency: 'GBP', at: new Date() });
  assert.deepEqual(result, { ok: true, amountMinor: 3000, remainingMinor: 2000 });
});

test('a card that cannot cover the order pays what it has', () => {
  /**
   * A £50 card against a £120 basket leaves £70 to pay. Refusing instead would
   * be telling a customer their money is not usable because there is not enough
   * of it.
   */
  const result = spend(card(), { amountDueMinor: 12000, currency: 'GBP', at: new Date() });
  assert.deepEqual(result, { ok: true, amountMinor: 5000, remainingMinor: 0 });
});

test('a card never pays more than it holds', () => {
  const result = spend(card({}), { amountDueMinor: 999999, currency: 'GBP', at: new Date() });
  assert.ok(result.ok && result.amountMinor <= 5000);
});

test('an empty card is refused rather than paying zero', () => {
  const result = spend({ ...card(), balanceMinor: 0 }, { amountDueMinor: 1000, currency: 'GBP', at: new Date() });
  assert.equal(result.ok, false);
  assert.match(result.reason, /no balance left/);
});

test('a disabled card does not pay', () => {
  const result = spend({ ...card(), status: 'disabled' }, { amountDueMinor: 1000, currency: 'GBP', at: new Date() });
  assert.equal(result.ok, false);
  assert.match(result.reason, /turned off/);
});

test('an expired card is refused AND keeps its balance', () => {
  /**
   * Whether an expired balance reverts to the shop is a question of local law
   * and the merchant's terms. Zeroing the column here would answer it silently,
   * in the shop's favour, for every merchant on the platform.
   */
  const expired = { ...card(), expiresAt: new Date('2026-01-01T00:00:00Z') };
  const result = spend(expired, { amountDueMinor: 1000, currency: 'GBP', at: new Date('2026-08-10T00:00:00Z') });

  assert.equal(result.ok, false);
  assert.match(result.reason, /expired on 2026-01-01/);
  assert.equal(expired.balanceMinor, 5000, 'the money is still somebody’s');
});

test('a card in another currency is refused rather than converted', () => {
  const result = spend(card(), { amountDueMinor: 1000, currency: 'USD', at: new Date() });
  assert.equal(result.ok, false);
  assert.match(result.reason, /different currency/);
});

test('an order with nothing left to pay takes nothing off the card', () => {
  for (const due of [0, -100]) {
    const result = spend(card(), { amountDueMinor: due, currency: 'GBP', at: new Date() });
    assert.equal(result.ok, false, `due ${due}`);
  }
});

// ------------------------------------------------------------ issuing rules

test('a card has to be worth something', () => {
  for (const amount of [0, -500, 12.5]) {
    assert.throws(
      () => assertIssuable({ initialBalanceMinor: amount, currency: 'GBP', expiresAt: null, note: null }),
      (error) => error instanceof GiftCardRuleError && error.field === 'initialBalanceMinor',
    );
  }
});

test('an absurd amount is refused rather than issued by a typo', () => {
  // An unsecured bearer instrument. A mistyped amount is the shop's loss.
  assert.throws(
    () => assertIssuable({ initialBalanceMinor: 900_000_000, currency: 'GBP', expiresAt: null, note: null }),
    (error) => error instanceof GiftCardRuleError && error.field === 'initialBalanceMinor',
  );
});

test('a balance without a currency is refused', () => {
  assert.throws(
    () => assertIssuable({ initialBalanceMinor: 1000, currency: '', expiresAt: null, note: null }),
    (error) => error instanceof GiftCardRuleError && error.field === 'currency',
  );
});

// ------------------------------------------------------- adjusting by hand

test('a merchant cannot adjust a card below nothing', () => {
  assert.throws(
    () => adjustedBalance(card(), -1),
    (error) => error instanceof GiftCardRuleError && error.field === 'balanceMinor',
  );
});

test('a merchant cannot top a card up past its face value', () => {
  /**
   * That is issuing a new card without anybody paying for it — the same money
   * appearing twice, which is the failure this whole module is arranged around.
   */
  assert.throws(
    () => adjustedBalance(card(), 6000),
    (error) => error instanceof GiftCardRuleError && error.field === 'balanceMinor',
  );
  assert.equal(adjustedBalance(card(), 5000), 5000, 'back up to face value is fine');
});

test('status follows the balance, except when a merchant turned it off', () => {
  assert.equal(statusFor({ status: 'active', balanceMinor: 500 }), 'active');
  // A spent card must not sit in the list still looking spendable.
  assert.equal(statusFor({ status: 'active', balanceMinor: 0 }), 'used');
  // But "off" is a decision about the card, not a fact about its balance.
  assert.equal(statusFor({ status: 'disabled', balanceMinor: 5000 }), 'disabled');
});

// ------------------------------------------- why a card was refused (R32)

/**
 * **B36-003.** Every refusal carried a sentence and nothing a machine could
 * read, so the storefront collapsed all five into one `gift_card.refused` code
 * — which satisfies R32's letter and defeats its purpose. A translation cannot
 * key off English, and "expired" and "wrong currency" are different words in
 * every language a shop sells in.
 *
 * Pinned as a MAP rather than one case each, so adding a sixth refusal without
 * a `why` fails here instead of silently becoming untranslatable.
 */
test('each refusal carries a distinct machine-readable reason', () => {
  const at = new Date('2026-08-10T00:00:00Z');
  const due = { amountDueMinor: 1000, currency: 'GBP', at };

  const cases = [
    ['disabled', card({ status: 'disabled' })],
    ['no_balance', card({ balanceMinor: 0 })],
    ['expired', card({ expiresAt: new Date('2026-01-01T00:00:00Z') })],
    ['currency', card({ currency: 'USD' })],
  ];

  for (const [why, subject] of cases) {
    const result = spend(subject, due);
    assert.equal(result.ok, false, why);
    assert.equal(result.why, why);
    // The sentence is still there — the code is in addition to it, not instead.
    assert.match(result.reason, /^That gift card .*\.$/, why);
  }

  const nothingDue = spend(card(), { amountDueMinor: 0, currency: 'GBP', at });
  assert.equal(nothingDue.why, 'nothing_due');

  // Distinct, which is the whole point.
  const whys = cases.map(([why]) => why);
  assert.equal(new Set(whys).size, whys.length);
});

test('a card that pays still reports no refusal reason', () => {
  const result = spend(card(), { amountDueMinor: 1000, currency: 'GBP', at: new Date() });
  assert.equal(result.ok, true);
  assert.equal(result.why, undefined);
  assert.equal(result.amountMinor, 1000);
});
