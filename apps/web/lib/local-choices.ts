/**
 * Web · lib/local-choices.ts
 * The names of zones, languages, currencies and countries, in the reader's
 * language.
 *
 * The API decides which values a store may have; what to call them is the
 * reader's business. Worked out on the server and handed to the form, because
 * the browser may name a zone differently and the two drawings must agree.
 * Layer: web/lib.
 */

import { LOCALES } from '@deservefirst/contracts';

import type { StoreProfileDto } from './types';

export interface Choice {
  readonly value: string;
  readonly label: string;
}

/** `GMT-08:00`, or `GMT+00:00` for the zone that has none to state. */
function offsetOf(zone: string, at: Date): string {
  const part = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' })
    .formatToParts(at)
    .find((entry) => entry.type === 'timeZoneName');
  const text = part?.value ?? 'GMT';
  return text === 'GMT' ? 'GMT+00:00' : text;
}

const minutes = (offset: string): number => {
  const [, sign, hours, rest] = /^GMT([+-])(\d+):(\d+)$/.exec(offset) ?? [];
  return (Number(hours ?? 0) * 60 + Number(rest ?? 0)) * (sign === '-' ? -1 : 1);
};

/**
 * `(GMT+01:00) Paris, heure d’Europe centrale`, west to east.
 *
 * The offset is today's, so it moves with summer time instead of being right
 * for half the year.
 */
export function zoneChoices(zones: readonly Choice[], locale: string, at = new Date()): Choice[] {
  return zones
    .map(({ value }) => {
      const offset = offsetOf(value, at);
      const place = value.split('/').slice(1).reverse().join(', ').replaceAll('_', ' ') || value;
      const name = new Intl.DateTimeFormat(locale, { timeZone: value, timeZoneName: 'longGeneric' })
        .formatToParts(at)
        .find((entry) => entry.type === 'timeZoneName')?.value;
      // Some zones have no name but their offset, which is already in front.
      const named = name && name !== place && !/^(GMT|UTC)/.test(name) ? `${place} · ${name}` : place;
      return { value, label: `(${offset}) ${named}`, at: minutes(offset), place };
    })
    .sort((one, other) => one.at - other.at || one.place.localeCompare(other.place))
    .map(({ value, label }) => ({ value, label }));
}

/** The API's own label stays when the reader's language has no name for one. */
function named(
  choices: readonly Choice[],
  locale: string,
  type: 'language' | 'currency' | 'region',
): Choice[] {
  const names = new Intl.DisplayNames(locale, { type, languageDisplay: 'standard', fallback: 'none' });
  return choices.map(({ value, label }) => {
    const name = names.of(value);
    if (!name) return { value, label };
    const text = name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
    return { value, label: type === 'currency' ? `${text} (${value})` : text };
  });
}

/**
 * Countries by name, in the order of those names. For any screen that lists or
 * shows one: a browser's own list of names may be another edition of it, and
 * drawing the page twice from two editions is an error.
 */
export const countryChoices = (choices: readonly Choice[], locale: string): Choice[] =>
  named(choices, locale, 'region').sort((one, other) => one.label.localeCompare(other.label, locale));

export function localChoices(
  { choices, defaultLocale }: Pick<StoreProfileDto, 'choices' | 'defaultLocale'>,
  locale: string,
): StoreProfileDto['choices'] {
  // A store may publish in a language this install no longer lists. It is still
  // the store's language, so it is named and offered like the others.
  const locales = choices.locales.some((entry) => entry.value === defaultLocale)
    ? choices.locales
    : [{ value: defaultLocale, label: defaultLocale }, ...choices.locales];
  return {
    timeZones: zoneChoices(choices.timeZones, locale),
    locales: named(locales, locale, 'language'),
    currencies: named(choices.currencies, locale, 'currency'),
    countries: countryChoices(choices.countries, locale),
  };
}

/** Every language this install has, by its code, as it reads inside a sentence. */
export function languageNames(locale: string): Record<string, string> {
  const names = new Intl.DisplayNames(locale, { type: 'language', languageDisplay: 'standard' });
  return Object.fromEntries(LOCALES.map(({ value }) => [value, names.of(value) ?? value]));
}
