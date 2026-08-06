/**
 * Payments · tests/offline.test.mjs
 * Cash on delivery, bank transfer, cheque.
 *
 * The one payment method that can be built and proven without an account
 * anywhere — and the one where the most damaging mistake is the easiest to
 * make, because "the customer chose a payment method and the order went
 * through" reads a lot like "paid".
 *
 * It is not. The first test here is the one that matters.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  asProvider,
  assertOfflineMethodValid,
  instructionsFor,
  OfflineMethodInvalidError,
  openingStatusFor,
  PLATFORM_APP_ID,
  supports,
} from '../../../../dist/modules/payments/domain/index.js';

const cod = (overrides = {}) => ({
  id: 'off_cod',
  name: 'Cash on delivery',
  instructions: 'Please have the exact amount ready for the courier.',
  requiresApproval: false,
  active: true,
  ...overrides,
});

// ------------------------------------------------ the rule that matters most

test('an offline payment is never settled at checkout', async () => {
  /**
   * Nothing has been paid. Cash on delivery is money that will arrive when the
   * parcel does; a bank transfer is money somebody has promised to send.
   *
   * Marking either as resolved would tell a merchant they have been paid when
   * they have not — and fulfilment, accounting and reporting are all decided on
   * that flag. `pending` is what the state machine already means by "accepted,
   * not settled".
   */
  assert.equal(openingStatusFor(cod()), 'pending');
  assert.equal(openingStatusFor(cod({ requiresApproval: true })), 'pending');
  assert.notEqual(openingStatusFor(cod()), 'resolved');
});

// --------------------------------------------------- it is a provider like any other

test('an offline method is a provider, so nothing downstream branches on it', async () => {
  /**
   * Two ways a payment can happen would mean two places to read to answer "was
   * this paid?". They differ only in who advances the session, and the state
   * machine already expresses that.
   */
  const provider = asProvider(cod());
  assert.deepEqual(provider.methodKinds, ['offline']);
  assert.equal(provider.active, true);
});

test('a first-party method belongs to the platform, not to an installable app', async () => {
  /**
   * A fake app id would put a row in the merchant's apps list that they could
   * uninstall — and thereby lose cash on delivery without meaning to.
   */
  assert.equal(asProvider(cod()).appId, PLATFORM_APP_ID);
});

test('it has no session URL, because there is nobody to call', async () => {
  const provider = asProvider(cod());
  assert.equal(provider.sessionUrl, null);
});

test('it restricts no currency or country', async () => {
  /**
   * A merchant taking cash takes whatever their store is priced in, wherever
   * they deliver. An empty list means "did not restrict itself".
   */
  const provider = asProvider(cod());
  assert.deepEqual(supports(provider, { currency: 'INR', country: 'IN' }), { ok: true });
  assert.deepEqual(supports(provider, { currency: 'GBP' }), { ok: true });
});

test('a disabled method is not offered', async () => {
  const provider = asProvider(cod({ active: false }));
  assert.deepEqual(supports(provider, { currency: 'GBP' }), { ok: false, reason: 'inactive' });
});

test('there is no such thing as a test cash-on-delivery', async () => {
  /**
   * Nothing to sandbox: no third party, no keys, no fake responses. A "test"
   * one would be a real one that lied about being real.
   */
  assert.equal(asProvider(cod()).testMode, false);
});

// ----------------------------------------------------------------- validation

test('a method with no instructions is refused', async () => {
  /**
   * Not pedantry. A customer who picks "bank transfer" and is shown nothing has
   * no way to pay: the order exists, the merchant waits for money that never
   * arrives, and neither of them knows why.
   */
  assert.throws(() => assertOfflineMethodValid(cod({ instructions: '' })), OfflineMethodInvalidError);
  assert.throws(() => assertOfflineMethodValid(cod({ instructions: '   ' })), OfflineMethodInvalidError);
});

test('a method a customer cannot name is refused', async () => {
  assert.throws(() => assertOfflineMethodValid(cod({ name: '  ' })), OfflineMethodInvalidError);
});

test('instructions nobody would read are refused', async () => {
  assert.throws(
    () => assertOfflineMethodValid(cod({ instructions: 'x'.repeat(2001) })),
    OfflineMethodInvalidError,
  );
  assertOfflineMethodValid(cod({ instructions: 'x'.repeat(2000) }));
});

// ------------------------------------------------------------- what the customer sees

test('the amount is filled in, so instructions do not go stale', async () => {
  /**
   * "Transfer {{ amount }} to…" — a merchant should not have to keep a number
   * in their instructions that is wrong the moment prices change.
   */
  const method = cod({ instructions: 'Please transfer {{ amount }} to account 12345678.' });
  assert.equal(
    instructionsFor(method, { formatted: '£42.00' }),
    'Please transfer £42.00 to account 12345678.',
  );
});

test('instructions without a placeholder are left exactly as written', async () => {
  const method = cod({ instructions: 'Pay the courier in cash.' });
  assert.equal(instructionsFor(method, { formatted: '£42.00' }), 'Pay the courier in cash.');
});

test('the placeholder is filled in wherever it appears, however it is spaced', async () => {
  const method = cod({ instructions: '{{amount}} now, {{ amount }} on delivery.' });
  assert.equal(instructionsFor(method, { formatted: '£5' }), '£5 now, £5 on delivery.');
});
