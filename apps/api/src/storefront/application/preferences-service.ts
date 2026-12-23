/**
 * Storefront · application/preferences-service.ts
 * Reading and changing a store's online-store preferences.
 * Layer: application.
 */

import {
  HOME_DESCRIPTION_MAX,
  HOME_TITLE_MAX,
  isShareableImage,
  NO_PREFERENCES,
  preferenceText,
  type PreferenceRefusal,
  type PreferencesRecord,
  type StorefrontPreferences,
} from '../domain/preferences';

type Field = 'homeTitle' | 'homeDescription' | 'socialImage';

export class PreferencesRefused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(
    readonly reason: PreferenceRefusal,
    readonly pointer?: Field,
    readonly params: Readonly<Record<string, number>> = {},
  ) {
    super(`Online store preferences refused: ${reason}`);
    this.name = 'PreferencesRefused';
    const conflict = reason === 'preferences.error.changed';
    this.status = conflict ? 409 : 422;
    this.code = conflict ? 'conflict' : 'validation_failed';
  }
}

export interface PreferencesPorts {
  read(): Promise<PreferencesRecord | null>;
  /** False when the stored version is no longer `next.version - 1`. */
  write(next: PreferencesRecord): Promise<boolean>;
  /** A file of THIS store, or null. */
  file(id: string): Promise<{ readonly url: string; readonly mimeType: string } | null>;
  changed(): Promise<void>;
}

export class PreferencesService {
  constructor(private readonly ports: PreferencesPorts) {}

  async get(): Promise<StorefrontPreferences> {
    const record = await this.ports.read();
    if (!record) return NO_PREFERENCES;
    // Looked up each time, so an image deleted from the library stops being
    // shared rather than leaving every link with a broken picture.
    const file = record.socialImageFileId ? await this.ports.file(record.socialImageFileId) : null;
    return {
      homeTitle: record.homeTitle,
      homeDescription: record.homeDescription,
      socialImage: file ? { fileId: record.socialImageFileId as string, url: file.url } : null,
      version: record.version,
    };
  }

  /** Only what is named changes, and everything is checked before the write. */
  async save(input: {
    readonly homeTitle?: unknown;
    readonly homeDescription?: unknown;
    readonly socialImageFileId?: unknown;
    /** The version the editor was shown, when it says. */
    readonly expectedVersion?: unknown;
  }): Promise<StorefrontPreferences> {
    const current: PreferencesRecord = (await this.ports.read()) ?? {
      homeTitle: null,
      homeDescription: null,
      socialImageFileId: null,
      version: 0,
    };
    if (typeof input.expectedVersion === 'number' && input.expectedVersion !== current.version) {
      throw new PreferencesRefused('preferences.error.changed');
    }

    const next: PreferencesRecord = {
      homeTitle:
        input.homeTitle === undefined
          ? current.homeTitle
          : within(input.homeTitle, HOME_TITLE_MAX, 'homeTitle', 'preferences.error.titleTooLong'),
      homeDescription:
        input.homeDescription === undefined
          ? current.homeDescription
          : within(
              input.homeDescription,
              HOME_DESCRIPTION_MAX,
              'homeDescription',
              'preferences.error.descriptionTooLong',
            ),
      socialImageFileId:
        input.socialImageFileId === undefined
          ? current.socialImageFileId
          : await this.image(input.socialImageFileId),
      version: current.version + 1,
    };

    if (!(await this.ports.write(next))) {
      throw new PreferencesRefused('preferences.error.changed');
    }
    await this.ports.changed();
    return this.get();
  }

  /**
   * An id, never a URL. A URL from the browser would let this store's shared
   * links show a picture it does not host and cannot vouch for.
   */
  private async image(id: unknown): Promise<string | null> {
    if (id === null || id === '') return null;
    const file = typeof id === 'string' ? await this.ports.file(id) : null;
    if (!file) throw new PreferencesRefused('preferences.error.imageMissing', 'socialImage');
    if (!isShareableImage(file.mimeType)) {
      throw new PreferencesRefused('preferences.error.imageNotImage', 'socialImage');
    }
    return id as string;
  }
}

function within(
  value: unknown,
  max: number,
  field: Field,
  refusal: PreferenceRefusal,
): string | null {
  const text = preferenceText(value);
  if (text !== null && text.length > max) throw new PreferencesRefused(refusal, field, { max });
  return text;
}
