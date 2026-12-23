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

/** Names the runtime still lists under an older spelling, as IANA writes them today. */
const RENAMED: Readonly<Record<string, string>> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Coral_Harbour': 'America/Atikokan',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Louisville': 'America/Kentucky/Louisville',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
};

/**
 * Every IANA zone, from the runtime's own copy of the database.
 *
 * Still a closed list rather than free text: `Asia/Kolkata` typed as "IST"
 * would silently fall back to UTC, every date would be wrong and nothing would
 * report an error. The label here is the bare name; the admin adds the offset
 * and the reader's own words for it.
 */
export const TIME_ZONES: readonly { value: string; label: string }[] = [
  ...new Set(['UTC', ...Intl.supportedValuesOf('timeZone').map((zone) => RENAMED[zone] ?? zone)]),
].map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }));

/** Locales this install can serve. Same closed-list reasoning as the zones. */
export const LOCALES: readonly { value: string; label: string }[] = [
  { value: 'en-US', label: 'English (United States)' },
  { value: 'en-GB', label: 'English (United Kingdom)' },
  { value: 'fr-FR', label: 'French (France)' },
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
