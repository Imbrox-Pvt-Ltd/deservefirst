/**
 * Web · lib/partner-profile.ts
 * What the partner's own forms need from the server: countries by name in the
 * reader's language, and a first guess at theirs.
 * Layer: web/lib (server).
 */

import { headers } from 'next/headers';

import { COUNTRY_CODES, type PartnerProfile } from '@deservefirst/contracts';

import { countryChoices, type Choice } from './local-choices';
import { readerLocale } from './reader-locale';

/** One partner organization, as its own seat reads it. */
export interface PartnerDto {
  readonly id: string;
  readonly name: string;
  readonly websiteUrl: string | null;
  /** Null for a seat that may not change these settings. */
  readonly profile: PartnerProfile | null;
  readonly agreedAt: string | null;
  readonly version: number;
}

export async function countriesByName(): Promise<Choice[]> {
  return countryChoices(COUNTRY_CODES.map((value) => ({ value, label: value })), await readerLocale());
}

/** The country in the browser's first language, `fr-CA` for one. A guess the person can change. */
export async function likelyCountry(): Promise<string | null> {
  const first = (await headers()).get('accept-language')?.split(',')[0] ?? '';
  const code = /-([A-Za-z]{2})\b/.exec(first)?.[1]?.toUpperCase();
  return code && COUNTRY_CODES.includes(code) ? code : null;
}
