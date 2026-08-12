/**
 * Auth · domain/store-profile.ts
 * The store's own identity: what it is called, who to contact, and the defaults
 * every other number on the platform is expressed in.
 *
 * These are NOT layered settings, and the distinction is the whole reason this
 * file exists. A setting has a platform default a store may override — "allow
 * negative stock" means something at both levels. A store's NAME does not: there
 * is exactly one, it is a column on the store record, and the admin header,
 * every email and the storefront all read it from there. Modelling it as a
 * setting would give a merchant a field that saves somewhere nothing reads, and
 * that is precisely what the General screen did before this: six fields, none of
 * them declared by any module, every save refused by the API with a 422 the
 * screen never showed.
 *
 * Layer: domain (pure).
 */

// Core's list, not a second copy — a store and its own warehouses must agree
// about which countries exist. Re-exported because the settings controller
// ships the choices with the values.
import { COUNTRIES } from '../../core/reference/countries';
// Core's reader too (**B51-004**): the settings screen, the storefront and the
// product translations panel all have to agree about what a store's language
// list means, including when the column has never been written.
import { parseEnabledLocales } from '../../core/entity-toolkit/translations';

export { COUNTRIES };

/**
 * Where the business is.
 *
 * Field names follow the customers module's `Address` rather than inventing a
 * fourth spelling of the same thing — this platform already has three (customer,
 * shipping, order) and a `region` here beside a `province` there is how two
 * screens end up disagreeing about what to call the same box.
 *
 * Every part is optional. The reference shows a store address as just "United
 * States" until somebody fills the rest in, and refusing to save a partial one
 * would stop a merchant recording what they know today.
 */
export interface StoreAddress {
  readonly line1: string | null;
  readonly line2: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly postalCode: string | null;
  readonly countryCode: string | null;
}

export const EMPTY_ADDRESS: StoreAddress = {
  line1: null,
  line2: null,
  city: null,
  province: null,
  postalCode: null,
  countryCode: null,
};

export interface StoreProfile {
  readonly name: string;
  readonly contactEmail: string | null;
  readonly contactPhone: string | null;
  /** The defaults every other number is expressed in. */
  readonly timeZone: string;
  readonly defaultLocale: string;
  /**
   * Every language this store publishes in, the default one included
   * (**B51-004**).
   *
   * A store has always had exactly one language on this platform, which made
   * the product screen's Translations panel a form with nowhere to translate
   * INTO — it offered two hardcoded locales that were nobody's. This is the
   * list a merchant chooses, and the only list the translation write path will
   * accept a locale from.
   */
  readonly locales: readonly string[];
  readonly baseCurrency: string;
  /** Where the business is. Empty rather than absent when never filled in. */
  readonly address: StoreAddress;
}

export class StoreProfileInvalid extends Error {
  constructor(
    /** The field the message is about, so the form can point at it. */
    readonly field: keyof StoreProfile | keyof StoreAddress,
    message: string,
  ) {
    super(message);
    this.name = 'StoreProfileInvalid';
  }
}

/**
 * The IANA zone names this install offers.
 *
 * A closed list rather than free text: the zone is read by anything that turns a
 * timestamp into a date a merchant recognises, and `Asia/Kolkata` typed as
 * "IST" would silently fall back to UTC — every order would appear on the wrong
 * day, and nothing would report an error. Kept small on purpose; it grows when a
 * merchant needs one, not speculatively.
 */
export const TIME_ZONES: readonly { value: string; label: string }[] = [
  { value: 'UTC', label: '(GMT+00:00) UTC' },
  { value: 'America/Los_Angeles', label: '(GMT-08:00) Pacific Time (US & Canada)' },
  { value: 'America/New_York', label: '(GMT-05:00) Eastern Time (US & Canada)' },
  { value: 'Europe/London', label: '(GMT+00:00) London' },
  { value: 'Europe/Berlin', label: '(GMT+01:00) Berlin' },
  { value: 'Asia/Kolkata', label: '(GMT+05:30) India Standard Time' },
  { value: 'Asia/Singapore', label: '(GMT+08:00) Singapore' },
  { value: 'Australia/Sydney', label: '(GMT+11:00) Sydney' },
];

/** Locales this install can serve. Same closed-list reasoning as the zones. */
export const LOCALES: readonly { value: string; label: string }[] = [
  { value: 'en-US', label: 'English (United States)' },
  { value: 'en-GB', label: 'English (United Kingdom)' },
  { value: 'fr-CA', label: 'French (Canada)' },
  { value: 'de-DE', label: 'German (Germany)' },
  { value: 'hi-IN', label: 'Hindi (India)' },
];

/**
 * Currencies a store may price in.
 *
 * The base currency is what every stored amount MEANS, so changing it does not
 * convert anything — it reinterprets every price in the catalogue. That is a
 * decision with consequences well past this screen, which is why the UI says so
 * rather than treating it as one more dropdown.
 */
export const CURRENCIES: readonly { value: string; label: string }[] = [
  { value: 'USD', label: 'US dollar (USD)' },
  { value: 'GBP', label: 'British pound (GBP)' },
  { value: 'EUR', label: 'Euro (EUR)' },
  { value: 'INR', label: 'Indian rupee (INR)' },
  { value: 'CAD', label: 'Canadian dollar (CAD)' },
  { value: 'AUD', label: 'Australian dollar (AUD)' },
];

const has = (list: readonly { value: string }[], value: string) =>
  list.some((entry) => entry.value === value);

/**
 * A plausible address, not a deliverable one.
 *
 * Anything stricter is a promise this platform cannot keep: `a@b` is a valid
 * address by the RFC and the only way to know a mailbox exists is to send to it.
 * The check is here to catch a typo, not to police the internet.
 */
const looksLikeEmail = (value: string) => /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(value);

/**
 * Checks a profile before it is stored.
 *
 * **B52-003 is why `previous` exists.** The closed lists below say what an
 * install OFFERS, and applying them to a value nobody touched turns a legacy
 * row into a screen that cannot be used at all: the demo store's
 * `default_locale` is the bare tag `en`, which this list does not offer, so
 * every save of its name, its contact email or its address came back
 * `422 "en" is not a language this install offers` — pointing at a field the
 * request never sent. A store with data older than a list is not a store whose
 * merchant should be locked out of their own settings.
 *
 * So a closed list is enforced on what the merchant is CHANGING. Keeping a
 * legacy value is allowed; choosing a new one means choosing from the list.
 * `previous` absent means everything is new, which is what a store being
 * created is.
 */
export function assertStoreProfileValid(profile: StoreProfile, previous?: StoreProfile): void {
  /** Whether this field is what it already was — see the note above. */
  const unchanged = (field: 'timeZone' | 'defaultLocale' | 'baseCurrency'): boolean =>
    previous !== undefined && previous[field] === profile[field];

  const name = profile.name.trim();
  if (name === '') {
    throw new StoreProfileInvalid('name', 'A store needs a name — it is what staff and customers see.');
  }
  if (name.length > 255) {
    throw new StoreProfileInvalid('name', 'That name is too long for the field it is stored in.');
  }

  if (profile.contactEmail !== null && !looksLikeEmail(profile.contactEmail)) {
    throw new StoreProfileInvalid(
      'contactEmail',
      `"${profile.contactEmail}" is not an email address. Customers reply to this one.`,
    );
  }

  if (!unchanged('timeZone') && !has(TIME_ZONES, profile.timeZone)) {
    throw new StoreProfileInvalid('timeZone', `"${profile.timeZone}" is not a time zone this install offers.`);
  }
  if (!unchanged('defaultLocale') && !has(LOCALES, profile.defaultLocale)) {
    throw new StoreProfileInvalid('defaultLocale', `"${profile.defaultLocale}" is not a language this install offers.`);
  }
  /**
   * Every published language must be one this install can serve (**B51-004**).
   *
   * The same closed-list argument as the default locale, with one extra
   * consequence: a translation is stored against a locale, so a typo here would
   * put a merchant's French text under `fr-FRA` where nothing will ever read it
   * back. The default is always in the list by construction, so it is not
   * checked twice.
   */
  const kept = new Set(previous?.locales ?? []);
  for (const locale of profile.locales) {
    // A language the store already published stays published (**B52-003**),
    // including the default that was folded in from a legacy row. Adding one
    // means choosing from the list.
    if (!kept.has(locale) && !has(LOCALES, locale)) {
      throw new StoreProfileInvalid('locales', `"${locale}" is not a language this install offers.`);
    }
  }

  if (!unchanged('baseCurrency') && !has(CURRENCIES, profile.baseCurrency)) {
    throw new StoreProfileInvalid('baseCurrency', `"${profile.baseCurrency}" is not a currency this install offers.`);
  }

  assertStoreAddressValid(profile.address);
}

export function assertStoreAddressValid(address: StoreAddress): void {
  if (address.countryCode !== null && !has(COUNTRIES, address.countryCode)) {
    throw new StoreProfileInvalid(
      'countryCode',
      `"${address.countryCode}" is not a country this install offers.`,
    );
  }

  /**
   * A street with no country is not an address.
   *
   * Everything is optional on its own — the reference shows a store address as
   * just "United States" until the rest is filled in — but a line1 and a postal
   * code with no country cannot be posted to, taxed, or matched to a shipping
   * zone. Refusing here is what stops a half-address looking complete.
   */
  const located = [address.line1, address.city, address.province, address.postalCode].some(
    (part) => part !== null && part.trim() !== '',
  );
  if (located && address.countryCode === null) {
    throw new StoreProfileInvalid('countryCode', 'Choose the country this address is in.');
  }
}

/**
 * Applies a partial edit.
 *
 * `undefined` leaves a field alone and `null` clears an optional one — the
 * difference matters on a form that saves one card at a time, where "the
 * merchant did not touch the phone number" and "the merchant deleted the phone
 * number" arrive as different requests and must not be confused.
 */
export function applyStoreAddress(
  current: StoreAddress,
  patch: Partial<Record<keyof StoreAddress, string | null | undefined>>,
): StoreAddress {
  const part = (value: string | null | undefined, fallback: string | null) => {
    if (value === undefined) return fallback;
    const trimmed = (value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  };

  return {
    line1: part(patch.line1, current.line1),
    line2: part(patch.line2, current.line2),
    city: part(patch.city, current.city),
    province: part(patch.province, current.province),
    postalCode: part(patch.postalCode, current.postalCode),
    countryCode: part(patch.countryCode, current.countryCode),
  };
}

export function applyStoreProfile(
  current: StoreProfile,
  /**
   * `address` is excluded from the string record and given its own shape —
   * without the exclusion the intersection demands a value that is both a
   * string and an object, which nothing can satisfy.
   */
  patch: Partial<
    Record<Exclude<keyof StoreProfile, 'address' | 'locales'>, string | null | undefined>
  > & {
    readonly address?: Partial<Record<keyof StoreAddress, string | null | undefined>>;
    /** The languages card sends the whole list — a language is added or it is not. */
    readonly locales?: readonly string[];
  },
): StoreProfile {
  const text = (value: string | null | undefined, fallback: string) =>
    value === undefined ? fallback : (value ?? '').trim();
  const optional = (value: string | null | undefined, fallback: string | null) => {
    if (value === undefined) return fallback;
    const trimmed = (value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  };

  const defaultLocale = text(patch.defaultLocale, current.defaultLocale);

  return {
    name: text(patch.name, current.name),
    contactEmail: optional(patch.contactEmail, current.contactEmail),
    contactPhone: optional(patch.contactPhone, current.contactPhone),
    timeZone: text(patch.timeZone, current.timeZone),
    defaultLocale,
    /**
     * Normalised against the default that is being saved, not the stored one.
     *
     * Changing the default language and the published list in one request is a
     * single form submission, and folding in the OLD default would leave a
     * store publishing in a language the merchant just moved away from.
     */
    locales: parseEnabledLocales(patch.locales ?? current.locales, defaultLocale),
    baseCurrency: text(patch.baseCurrency, current.baseCurrency),
    // Same rule one level down: an address key the form did not send leaves
    // that part of the address exactly as it was.
    address: patch.address ? applyStoreAddress(current.address, patch.address) : current.address,
  };
}
