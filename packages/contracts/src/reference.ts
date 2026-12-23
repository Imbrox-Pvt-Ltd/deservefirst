/**
 * Contracts · reference.ts
 * The closed lists a store is configured from: time zones, locales, currencies.
 *
 * They live here rather than inside a module because two applications need the
 * same copy. `storeProfileController` serves them to the screen so a dropdown
 * cannot offer a value the API refuses — and then `apps/web` kept its own
 * hand-written currency list with four of these six, so CAD and AUD were values
 * the API accepted and the admin could not offer (B82-001). A module's domain
 * folder is unreachable from the admin, so one copy has to sit where both can
 * read it, and that is contracts.
 *
 * Adding a value: edit it here. Nothing else.
 * Layer: contracts (pure, no I/O).
 */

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
