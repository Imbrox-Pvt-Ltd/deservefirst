/**
 * Storefront · domain/visitor-privacy.ts
 * What a store asks its visitors about cookies, and where.
 *
 * Two questions, each for the regions the merchant chose: a banner that asks
 * before anything optional is loaded, and a page where a visitor can say that
 * their data is not to be sold or shared. Both start switched off.
 * Layer: domain (pure).
 */

import { EVERYWHERE, isRegionChoice, type VisitorRegion } from './visitor-regions';

/** What a visitor can allow, one by one. What the store cannot work without is not asked. */
export const PRIVACY_PURPOSES = ['preferences', 'analytics', 'marketing'] as const;
export type PrivacyPurpose = (typeof PRIVACY_PURPOSES)[number];

export const BANNER_POSITIONS = ['bottom', 'bottom-left', 'bottom-right'] as const;
export type BannerPosition = (typeof BANNER_POSITIONS)[number];

export const BANNER_SCHEMES = ['light', 'dark'] as const;
export type BannerScheme = (typeof BANNER_SCHEMES)[number];

export const BANNER_TITLE_MAX = 80;
export const BANNER_TEXT_MAX = 600;
export const OPT_OUT_TEXT_MAX = 4000;

export type RegionChoice = VisitorRegion | typeof EVERYWHERE;

export interface CookieBanner {
  readonly on: boolean;
  readonly regions: readonly RegionChoice[];
  /** Null is our own words, in the language of the page. */
  readonly title: string | null;
  readonly text: string | null;
  readonly position: BannerPosition;
  readonly scheme: BannerScheme;
}

export interface OptOutPage {
  readonly on: boolean;
  /** Where the link to the page is shown. The page itself opens for everybody. */
  readonly regions: readonly RegionChoice[];
  readonly text: string | null;
}

export interface VisitorPrivacy {
  readonly banner: CookieBanner;
  readonly optOut: OptOutPage;
  /** Counts saves, so two editors do not overwrite each other. 0 is never saved. */
  readonly version: number;
}

export const NO_PRIVACY: VisitorPrivacy = {
  banner: { on: false, regions: ['EEA', 'GB', 'CH'], title: null, text: null, position: 'bottom', scheme: 'light' },
  optOut: { on: false, regions: ['US'], text: null },
  version: 0,
};

/** Its address in a store. Themes and links can count on it. */
export const OPT_OUT_HANDLE = 'data-sharing-opt-out';

export type PrivacyRefusal =
  | 'privacy.error.regions'
  | 'privacy.error.titleLong'
  | 'privacy.error.textLong'
  | 'privacy.error.choice'
  | 'privacy.error.changed';

/** Known regions, each once; everywhere swallows the rest. Null when one is not known. */
export function regionsOf(value: unknown): readonly RegionChoice[] | null {
  if (!Array.isArray(value) || !value.every(isRegionChoice)) return null;
  return value.includes(EVERYWHERE) ? [EVERYWHERE] : [...new Set(value)];
}
