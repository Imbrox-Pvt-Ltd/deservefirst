/**
 * Auth · tests/store-profile.test.mjs
 * The store's own identity, and the difference between "left alone" and "cleared".
 *
 * These six fields were on the General settings screen for several batches and
 * none of them could be saved: they were declared in a React constant and
 * posted to the layered-settings endpoint, which refused each one because no
 * module declared them. The screen never showed the 422, so it looked like a
 * form that simply did nothing. What is tested here is the domain that now
 * backs them — particularly the patch semantics, because a settings screen that
 * saves one card at a time sends partial objects and confusing "absent" with
 * "empty" is how somebody's phone number disappears when they rename the store.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyStoreProfile,
  assertStoreProfileValid,
  CURRENCIES,
  LOCALES,
  StoreProfileInvalid,
  TIME_ZONES,
} from '../../../dist/auth/domain/store-profile.js';

const PROFILE = {
  name: 'Acme US',
  contactEmail: 'orders@acme.test',
  contactPhone: '+1 555 0100',
  timeZone: 'UTC',
  defaultLocale: 'en-US',
  baseCurrency: 'USD',
};

test('an ordinary profile is accepted', () => {
  assert.doesNotThrow(() => assertStoreProfileValid(PROFILE));
});

test('a store must have a name', () => {
  // The name is what staff see in the switcher and customers see in emails.
  assert.throws(() => assertStoreProfileValid({ ...PROFILE, name: '   ' }), StoreProfileInvalid);
});

test('the contact address must look like one', () => {
  assert.throws(
    () => assertStoreProfileValid({ ...PROFILE, contactEmail: 'orders at acme' }),
    StoreProfileInvalid,
  );
  // Absent is fine — a merchant may not want to publish one.
  assert.doesNotThrow(() => assertStoreProfileValid({ ...PROFILE, contactEmail: null }));
});

test('the zone, language and currency come from the closed lists', () => {
  /**
   * A free-text time zone would be accepted by the column and then silently
   * fall back to UTC everywhere it was read, putting every order on the wrong
   * day with nothing reporting an error.
   */
  assert.throws(() => assertStoreProfileValid({ ...PROFILE, timeZone: 'IST' }), StoreProfileInvalid);
  assert.throws(() => assertStoreProfileValid({ ...PROFILE, defaultLocale: 'klingon' }), StoreProfileInvalid);
  assert.throws(() => assertStoreProfileValid({ ...PROFILE, baseCurrency: 'XYZ' }), StoreProfileInvalid);

  // And every offered option passes the check that guards it.
  for (const zone of TIME_ZONES) {
    assert.doesNotThrow(() => assertStoreProfileValid({ ...PROFILE, timeZone: zone.value }));
  }
  for (const locale of LOCALES) {
    assert.doesNotThrow(() => assertStoreProfileValid({ ...PROFILE, defaultLocale: locale.value }));
  }
  for (const currency of CURRENCIES) {
    assert.doesNotThrow(() => assertStoreProfileValid({ ...PROFILE, baseCurrency: currency.value }));
  }
});

test('a field the form did not send is left alone', () => {
  /**
   * The General screen saves "Store details" and "Store defaults" separately.
   * If absent meant empty, saving the name would wipe the time zone.
   */
  const next = applyStoreProfile(PROFILE, { name: 'Acme US Wholesale' });
  assert.equal(next.name, 'Acme US Wholesale');
  assert.equal(next.contactPhone, PROFILE.contactPhone);
  assert.equal(next.timeZone, 'UTC');
});

test('an explicit null clears an optional field', () => {
  // Deleting a phone number is a thing a merchant does on purpose.
  const next = applyStoreProfile(PROFILE, { contactPhone: null });
  assert.equal(next.contactPhone, null);
  assert.equal(next.contactEmail, PROFILE.contactEmail, 'the other field is untouched');
});

test('an emptied text box clears rather than storing blank', () => {
  // "" from a cleared input means the same thing a merchant meant by clearing it.
  assert.equal(applyStoreProfile(PROFILE, { contactEmail: '   ' }).contactEmail, null);
});

test('surrounding whitespace does not become part of the name', () => {
  assert.equal(applyStoreProfile(PROFILE, { name: '  Acme  ' }).name, 'Acme');
});
