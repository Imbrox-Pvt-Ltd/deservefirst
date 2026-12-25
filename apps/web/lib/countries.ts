/**
 * Web · lib/countries.ts
 * The country list, as codes with names resolved by the platform.
 *
 * Codes are stored; NAMES ARE NOT. `Intl.DisplayNames` already knows what every
 * one of these is called, in the reader's language, and keeps up with renames
 * without us shipping a release. A hand-written list of 250 English names is a
 * translation job, a maintenance job, and a political argument we would be
 * having in a source file.
 *
 * ISO 3166-1 alpha-2, which is what the reference's selector carries and what
 * every tax, shipping and payment provider expects — so the value that leaves
 * this control needs no mapping to be useful anywhere else.
 * Layer: web.
 */

/**
 * Ordered by name at render time, not here. Sorting by code would put Åland
 * before Afghanistan, and sorting English names would be wrong in any other
 * language.
 */
const CODES = [
  'AE','AR','AT','AU','BD','BE','BG','BR','CA','CH','CL','CN','CO','CY','CZ','DE','DK','EE','EG',
  'ES','FI','FR','GB','GR','HK','HR','HU','ID','IE','IL','IN','IS','IT','JP','KE','KR','LK','LT',
  'LU','LV','MA','MT','MX','MY','NG','NL','NO','NP','NZ','PE','PH','PK','PL','PT','RO','RS','SA',
  'SE','SG','SI','SK','TH','TR','TW','UA','US','VN','ZA',
] as const;

/**
 * India, matching the captured flow's default. It should really come from the
 * request's own geography — an IP hint or the Accept-Language header — and
 * that is a change to the page that renders this, not to the list.
 */
export const DEFAULT_COUNTRY = 'IN';

export interface CountryOption {
  readonly label: string;
  readonly value: string;
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    // An engine without the region data still gets a working selector.
    return code;
  }
}

export function countryOptions(locale = 'en'): readonly CountryOption[] {
  return CODES.map((code) => ({ value: code, label: countryName(code, locale) })).sort((a, b) =>
    // Compared in the target language, so accented names sort where a reader
    // of that language expects rather than after Z.
    a.label.localeCompare(b.label, locale),
  );
}

/** The default list, for screens with no locale of their own yet. */
export const COUNTRIES = countryOptions();
