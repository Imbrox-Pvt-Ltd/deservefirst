/**
 * Core · reference/countries.ts
 * The countries this install can hold an address in.
 *
 * In core because more than one module needs the same answer: a store has an
 * address, a location has a country, and a customer will. Two lists would drift
 * the moment somebody added a country to one of them, and the symptom would be
 * a store that can be located somewhere its own warehouse cannot.
 *
 * Closed rather than free text: the code is what a tax rule, a shipping zone
 * and a payment provider each branch on, so a typed "USA" is a value every one
 * of them fails to match while the field looks filled in. Two-letter ISO codes,
 * which is what the platform already stores on locations.
 *
 * Kept short on purpose. It grows when a merchant needs one, not speculatively.
 * Layer: core.
 */

export const COUNTRIES: readonly { value: string; label: string }[] = [
  { value: 'US', label: 'United States' },
  { value: 'CA', label: 'Canada' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'IE', label: 'Ireland' },
  { value: 'DE', label: 'Germany' },
  { value: 'FR', label: 'France' },
  { value: 'ES', label: 'Spain' },
  { value: 'IN', label: 'India' },
  { value: 'SG', label: 'Singapore' },
  { value: 'AU', label: 'Australia' },
  { value: 'NZ', label: 'New Zealand' },
];

export const isCountryCode = (value: string | null | undefined): boolean =>
  typeof value === 'string' && COUNTRIES.some((country) => country.value === value);

/** The name for a code, or the code itself when it is not one this install knows. */
export const countryName = (code: string): string =>
  COUNTRIES.find((country) => country.value === code)?.label ?? code;
