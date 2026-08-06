/**
 * Payments · tests/provider.test.mjs
 * What an app has to tell us before it can take money.
 *
 * A provider offered at checkout that then refuses the currency is worse than
 * one never offered — the customer has already committed by the time they find
 * out. So the claims are checked when the app registers, and checked again
 * cheaply before the option is shown.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assertProviderValid,
  ProviderInvalidError,
  supports,
} from '../../../../dist/modules/payments/domain/index.js';

const provider = (overrides = {}) => ({
  id: 'pp_1',
  appId: 'app_1',
  name: 'Test Payments',
  methodKinds: ['card'],
  currencies: [],
  countries: [],
  sessionUrl: 'https://provider.example/sessions',
  testMode: false,
  active: true,
  ...overrides,
});

// -------------------------------------------------------- what it accepts

test('a provider that named no currencies takes whatever the store takes', async () => {
  /**
   * The common case, and the one an "empty means nothing" reading would break:
   * most providers do not restrict themselves, and hiding every one of them
   * leaves a checkout with no payment options at all.
   */
  assert.deepEqual(supports(provider(), { currency: 'GBP' }), { ok: true });
  assert.deepEqual(supports(provider(), { currency: 'JPY', country: 'JP' }), { ok: true });
});

test('a restricted provider is offered only where it works', async () => {
  const eu = provider({ currencies: ['EUR'], countries: ['DE', 'FR'] });

  assert.deepEqual(supports(eu, { currency: 'EUR', country: 'DE' }), { ok: true });
  assert.deepEqual(supports(eu, { currency: 'GBP', country: 'DE' }), { ok: false, reason: 'currency' });
  assert.deepEqual(supports(eu, { currency: 'EUR', country: 'US' }), { ok: false, reason: 'country' });
});

test('a currency is matched however it was written', async () => {
  const one = provider({ currencies: ['EUR'] });
  assert.deepEqual(supports(one, { currency: ' eur ' }), { ok: true });
});

test('an unknown country is not a reason to hide a provider', async () => {
  /**
   * A shopper who has not said where they are yet still needs to see payment
   * options. Refusing until the country is known would empty the checkout for
   * everybody before they reach the address step.
   */
  const eu = provider({ countries: ['DE'] });
  assert.deepEqual(supports(eu, { currency: 'EUR' }), { ok: true });
  assert.deepEqual(supports(eu, { currency: 'EUR', country: null }), { ok: true });
  assert.deepEqual(supports(eu, { currency: 'EUR', country: '' }), { ok: true });
});

test('an inactive provider is never offered, whatever else it claims', async () => {
  const off = provider({ active: false, currencies: [], countries: [] });
  assert.deepEqual(supports(off, { currency: 'GBP' }), { ok: false, reason: 'inactive' });
});

test('a method the provider does not do is a reason, not a silent pass', async () => {
  const cardsOnly = provider({ methodKinds: ['card'] });
  assert.deepEqual(supports(cardsOnly, { currency: 'GBP', methodKind: 'wallet' }), {
    ok: false,
    reason: 'method',
  });
  assert.deepEqual(supports(cardsOnly, { currency: 'GBP', methodKind: 'card' }), { ok: true });
});

test('the reason is returned, because a merchant has to be told', async () => {
  /**
   * A checkout with no payment options is a support ticket. The reason turns it
   * into something a merchant can act on themselves.
   */
  const result = supports(provider({ currencies: ['EUR'] }), { currency: 'GBP' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'currency');
});

// -------------------------------------------------------- what it refuses

test('a session URL must be https, with no exception for localhost', async () => {
  /**
   * A development convenience here is one somebody eventually ships, and what
   * travels is a payment amount and an order reference.
   */
  for (const url of ['http://provider.example/s', 'http://localhost:3000/s', 'ftp://x/y', 'not a url']) {
    assert.throws(
      () => assertProviderValid(provider({ sessionUrl: url })),
      ProviderInvalidError,
      url,
    );
  }
  assertProviderValid(provider({ sessionUrl: 'https://provider.example/s' }));
});

test('a provider with no app cannot be reached, so it cannot be registered', async () => {
  assert.throws(() => assertProviderValid(provider({ appId: '' })), ProviderInvalidError);
});

test('a provider a merchant cannot recognise is refused', async () => {
  assert.throws(() => assertProviderValid(provider({ name: '   ' })), ProviderInvalidError);
});

test('a provider must do at least one kind of payment', async () => {
  assert.throws(() => assertProviderValid(provider({ methodKinds: [] })), ProviderInvalidError);
});

test('a method kind nobody designed a checkout for is refused', async () => {
  /**
   * A checkout renders these. An unknown family has no icon, no copy and no
   * flow, so accepting it means showing a customer a button nobody built.
   */
  assert.throws(
    () => assertProviderValid(provider({ methodKinds: ['crypto'] })),
    ProviderInvalidError,
  );
});

test('currency and country codes are checked when they are claimed', async () => {
  /**
   * Caught at registration rather than at checkout: "GB" as a currency or
   * "GBR" as a country would otherwise be found by a customer, mid-purchase,
   * as an option that never matches.
   */
  assert.throws(() => assertProviderValid(provider({ currencies: ['GB'] })), ProviderInvalidError);
  assert.throws(() => assertProviderValid(provider({ currencies: ['eur'] })), ProviderInvalidError);
  assert.throws(() => assertProviderValid(provider({ countries: ['GBR'] })), ProviderInvalidError);
  assertProviderValid(provider({ currencies: ['EUR', 'GBP'], countries: ['DE', 'GB'] }));
});

test('test mode is a flag, not something inferred from a key', async () => {
  /**
   * Every provider spells their test credentials differently. Guessing wrong
   * means refusing real payments or, worse, taking fake ones as real.
   */
  const live = provider({ testMode: false });
  const sandbox = provider({ testMode: true });
  assertProviderValid(live);
  assertProviderValid(sandbox);
  assert.equal(live.testMode, false);
  assert.equal(sandbox.testMode, true);
});
