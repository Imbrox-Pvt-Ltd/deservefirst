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

export interface StoreProfile {
  readonly name: string;
  readonly contactEmail: string | null;
  readonly contactPhone: string | null;
  /** The defaults every other number is expressed in. */
  readonly timeZone: string;
  readonly defaultLocale: string;
  readonly baseCurrency: string;
}

export class StoreProfileInvalid extends Error {
  constructor(
    readonly field: keyof StoreProfile,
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

export function assertStoreProfileValid(profile: StoreProfile): void {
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

  if (!has(TIME_ZONES, profile.timeZone)) {
    throw new StoreProfileInvalid('timeZone', `"${profile.timeZone}" is not a time zone this install offers.`);
  }
  if (!has(LOCALES, profile.defaultLocale)) {
    throw new StoreProfileInvalid('defaultLocale', `"${profile.defaultLocale}" is not a language this install offers.`);
  }
  if (!has(CURRENCIES, profile.baseCurrency)) {
    throw new StoreProfileInvalid('baseCurrency', `"${profile.baseCurrency}" is not a currency this install offers.`);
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
export function applyStoreProfile(
  current: StoreProfile,
  patch: Partial<Record<keyof StoreProfile, string | null | undefined>>,
): StoreProfile {
  const text = (value: string | null | undefined, fallback: string) =>
    value === undefined ? fallback : (value ?? '').trim();
  const optional = (value: string | null | undefined, fallback: string | null) => {
    if (value === undefined) return fallback;
    const trimmed = (value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  };

  return {
    name: text(patch.name, current.name),
    contactEmail: optional(patch.contactEmail, current.contactEmail),
    contactPhone: optional(patch.contactPhone, current.contactPhone),
    timeZone: text(patch.timeZone, current.timeZone),
    defaultLocale: text(patch.defaultLocale, current.defaultLocale),
    baseCurrency: text(patch.baseCurrency, current.baseCurrency),
  };
}
