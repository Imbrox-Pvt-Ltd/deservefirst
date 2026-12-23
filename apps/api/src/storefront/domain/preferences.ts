/**
 * Storefront · domain/preferences.ts
 * What a merchant says about the shop as a whole: how its home page appears in
 * a search result, and the picture a shared link shows.
 *
 * Every other page describes itself from its own record. The home page has no
 * record, so without these its search listing was the shop's name and nothing.
 * Layer: domain (pure).
 */

export const HOME_TITLE_MAX = 70;
export const HOME_DESCRIPTION_MAX = 320;

/** As stored. Version 0 is a store that has never saved any. */
export interface PreferencesRecord {
  readonly homeTitle: string | null;
  readonly homeDescription: string | null;
  readonly socialImageFileId: string | null;
  readonly version: number;
}

export interface StorefrontPreferences {
  readonly homeTitle: string | null;
  readonly homeDescription: string | null;
  /** The URL is absolute, because its reader is a crawler on another site. */
  readonly socialImage: { readonly fileId: string; readonly url: string } | null;
  readonly version: number;
}

export const NO_PREFERENCES: StorefrontPreferences = {
  homeTitle: null,
  homeDescription: null,
  socialImage: null,
  version: 0,
};

/** Why a value was refused, as a catalogue key. */
export type PreferenceRefusal =
  | 'preferences.error.titleTooLong'
  | 'preferences.error.descriptionTooLong'
  | 'preferences.error.imageMissing'
  | 'preferences.error.imageNotImage'
  | 'preferences.error.changed';

/** One line of plain text; blank means "not set". */
export function preferenceText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
  return text === '' ? null : text;
}

/** SVG is an image, and no sharing service will draw one. */
export function isShareableImage(mimeType: string): boolean {
  return /^image\/(jpeg|png|gif|webp)$/i.test(mimeType);
}
