'use server';

/**
 * Web · app/actions/online-store-preferences.ts
 * Saving the home page's search listing and the social sharing image.
 * Layer: web/actions.
 */

import { storePaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface PreferencesResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly pointer?: string;
}

export async function saveOnlineStorePreferences(
  handle: string,
  input: {
    homeTitle: string;
    homeDescription: string;
    socialImageFileId: string | null;
    /** What this screen was drawn from; a newer one is not overwritten. */
    expectedVersion: number;
  },
): Promise<PreferencesResult> {
  try {
    await apiFetch('/storefront/preferences', { method: 'PUT', body: JSON.stringify(input) });
    revalidatePath(storePaths.preferences(handle));
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, reason: 'state.saveFailed' };
  }
}
