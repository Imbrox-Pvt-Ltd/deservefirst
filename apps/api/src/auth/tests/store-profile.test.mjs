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
  assertStoreAddressValid,
  assertStoreProfileValid,
  COUNTRIES,
  CURRENCIES,
  EMPTY_ADDRESS,
  LOCALES,
  firstStoreLocale,
  StoreProfileInvalid,
  TIME_ZONES,
} from '../../../dist/auth/domain/store-profile.js';

const PROFILE = {
  name: 'Acme US',
  contactEmail: 'orders@acme.test',
  contactPhone: '+1 555 0100',
  timeZone: 'UTC',
  defaultLocale: 'en-US',
  locales: ['en-US'],
  baseCurrency: 'USD',
  address: EMPTY_ADDRESS,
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
  const offered = new Set(TIME_ZONES.map((zone) => zone.value));
  assert.ok(offered.size > 400, `${offered.size} zones`);
  for (const zone of ['UTC', 'Europe/Paris', 'Asia/Kolkata', 'Europe/Kyiv', 'America/Los_Angeles']) {
    assert.ok(offered.has(zone), zone);
  }
  assert.ok(LOCALES.some((locale) => locale.value === 'fr-FR'));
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

// --- the store address ---------------------------------------------------------

const ADDRESS = {
  line1: '14 Wharf Road',
  line2: null,
  city: 'Bristol',
  province: 'Somerset',
  postalCode: 'BS1 4RN',
  countryCode: 'GB',
};

test('a store with no address at all is valid', () => {
  // Most stores have not filled this in, and refusing to save anything else
  // until they do would be a worse screen than an empty card.
  assert.doesNotThrow(() => assertStoreAddressValid(EMPTY_ADDRESS));
});

test('a country on its own is valid', () => {
  /**
   * The reference shows a store address as just "United States" until the rest
   * is filled in, so this is the normal state of a new store rather than a
   * half-finished one.
   */
  assert.doesNotThrow(() =>
    assertStoreAddressValid({ ...EMPTY_ADDRESS, countryCode: 'US' }),
  );
});

test('a street with no country is refused', () => {
  /**
   * Everything is optional on its own, but a line1 and a postcode with no
   * country cannot be posted to, taxed, or matched to a shipping zone — and it
   * LOOKS complete, which is what makes it worth refusing.
   */
  for (const part of ['line1', 'city', 'province', 'postalCode']) {
    assert.throws(
      () => assertStoreAddressValid({ ...EMPTY_ADDRESS, [part]: 'something' }),
      StoreProfileInvalid,
      `${part} with no country should be refused`,
    );
  }
});

test('the country comes from the closed list', () => {
  assert.throws(
    () => assertStoreAddressValid({ ...ADDRESS, countryCode: 'XX' }),
    StoreProfileInvalid,
  );
  for (const country of COUNTRIES) {
    assert.doesNotThrow(() =>
      assertStoreAddressValid({ ...ADDRESS, countryCode: country.value }),
    );
  }
});

test('saving the details card leaves the address alone', () => {
  /**
   * The three cards on General save separately. If an absent `address` meant an
   * empty one, renaming the store would silently erase where the business is.
   */
  const next = applyStoreProfile({ ...PROFILE, address: ADDRESS }, { name: 'Acme US Wholesale' });
  assert.equal(next.name, 'Acme US Wholesale');
  assert.deepEqual(next.address, ADDRESS);
});

test('an address part the form did not send is left alone', () => {
  const next = applyStoreProfile({ ...PROFILE, address: ADDRESS }, { address: { city: 'Bath' } });
  assert.equal(next.address.city, 'Bath');
  assert.equal(next.address.line1, ADDRESS.line1, 'the street survived a city edit');
  assert.equal(next.address.countryCode, 'GB');
});

test('an emptied address box clears that part', () => {
  const next = applyStoreProfile({ ...PROFILE, address: ADDRESS }, { address: { province: '  ' } });
  assert.equal(next.address.province, null);
});

test('the profile check covers the address it carries', () => {
  // Otherwise a bad address would only be caught when somebody happened to
  // validate the address on its own.
  assert.throws(
    () => assertStoreProfileValid({ ...PROFILE, address: { ...EMPTY_ADDRESS, line1: '9 Mill Lane' } }),
    StoreProfileInvalid,
  );
});

// --- the languages a store publishes in (B51-004) ----------------------------

test('the default language is always among the published ones', () => {
  /**
   * A store that has never opened the languages card publishes in its default
   * language — that is what such a store does — and a merchant cannot unpublish
   * the one language their storefront is able to render in.
   */
  const none = applyStoreProfile(PROFILE, { locales: [] });
  assert.deepEqual(none.locales, ['en-US']);

  const dropped = applyStoreProfile(PROFILE, { locales: ['fr-CA'] });
  assert.deepEqual(dropped.locales, ['en-US', 'fr-CA'], 'the default first, then the rest');
});

test('the default that is being saved is the one folded in, not the stored one', () => {
  /**
   * Changing the default language and the published list is one form
   * submission. Folding in the OLD default would leave a store publishing in a
   * language the merchant has just moved away from.
   */
  const moved = applyStoreProfile(PROFILE, { defaultLocale: 'fr-CA', locales: ['en-US'] });
  assert.deepEqual(moved.locales, ['fr-CA', 'en-US']);
});

test('a published language must be one this install offers', () => {
  /**
   * The same closed-list argument as the default locale, with one extra
   * consequence: a translation is STORED against its locale, so `fr-FRA` would
   * put a merchant's French text where nothing ever reads it back.
   */
  assert.throws(
    () => assertStoreProfileValid({ ...PROFILE, locales: ['en-US', 'fr-FRA'] }),
    StoreProfileInvalid,
  );
  assert.doesNotThrow(() =>
    assertStoreProfileValid({ ...PROFILE, locales: ['en-US', 'fr-CA'] }),
  );
});

test('saving another card leaves the languages alone', () => {
  /**
   * The absent-means-untouched rule the rest of this file is about, applied to
   * the one field that is a list: renaming the store must not unpublish French.
   */
  const bilingual = applyStoreProfile(PROFILE, { locales: ['fr-CA'] });
  const renamed = applyStoreProfile(bilingual, { name: 'Acme Canada' });

  assert.deepEqual(renamed.locales, ['en-US', 'fr-CA']);
});

test('a language listed twice, or cased differently, is one language', () => {
  // BCP-47 normalisation, so `FR-ca` and `fr-CA` cannot both be stored and then
  // disagree about which one a translation belongs to.
  const messy = applyStoreProfile(PROFILE, { locales: ['fr-CA', 'FR-ca', 'fr-CA'] });
  assert.deepEqual(messy.locales, ['en-US', 'fr-CA']);
});

// --- a list a store's data predates (B52-003) --------------------------------

test('a legacy value nobody touched does not block saving something else', () => {
  /**
   * **B52-003.** The demo store's `default_locale` is the bare tag `en`, which
   * this install's list does not offer — so every save of its NAME came back
   * `422 "en" is not a language this install offers`, pointing at a field the
   * request never sent. A store with data older than a list is not a store
   * whose merchant should be locked out of their own settings.
   */
  const legacy = { ...PROFILE, defaultLocale: 'en', locales: ['en'] };
  const renamed = applyStoreProfile(legacy, { name: 'Demo Store' });

  assert.doesNotThrow(() => assertStoreProfileValid(renamed, legacy));
  assert.throws(() => assertStoreProfileValid(renamed), StoreProfileInvalid, 'still refused when it is new');
});

test('CHANGING a closed-list field still has to choose from the list', () => {
  const legacy = { ...PROFILE, defaultLocale: 'en', locales: ['en'] };
  const moved = applyStoreProfile(legacy, { defaultLocale: 'fr-FRA' });

  assert.throws(() => assertStoreProfileValid(moved, legacy), StoreProfileInvalid);
});

test('a legacy store can still add a language from the list', () => {
  /**
   * The half that matters for **B52-005**: the demo store is the only one with
   * a storefront, and it could not publish a second language until this.
   */
  const legacy = { ...PROFILE, defaultLocale: 'en', locales: ['en'] };
  const bilingual = applyStoreProfile(legacy, { locales: ['fr-CA'] });

  assert.deepEqual(bilingual.locales, ['en', 'fr-CA']);
  assert.doesNotThrow(() => assertStoreProfileValid(bilingual, legacy));
});

test('a new store starts in the language of whoever opens it, or in English', () => {
  for (const [spoken, starts] of [
    ['en-US', 'en-US'], ['fr-FR', 'fr-FR'], ['fr-ca', 'fr-CA'], ['fr', 'fr-FR'], ['de-AT', 'de-DE'],
    ['es-ES', 'en-US'], ['', 'en-US'], [null, 'en-US'], [undefined, 'en-US'],
  ]) assert.equal(firstStoreLocale(spoken), starts, String(spoken));
});
