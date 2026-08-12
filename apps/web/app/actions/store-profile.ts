'use server';

/**
 * Web · app/actions/store-profile.ts
 * The store's own identity, saved to the endpoint that owns it.
 *
 * Not `saveSetting`: these are columns on the store record, and the layered
 * settings endpoint refuses them by design. Sending them there is what the
 * General screen did before, which is why none of it saved.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';
import type { StoreProfileDto } from '../../lib/types';

export interface StoreProfileResult {
  readonly ok: boolean;
  readonly data?: StoreProfileDto;
  readonly error?: string;
}

export async function saveStoreProfile(
  handle: string,
  /**
   * `address` is nested, matching the endpoint: its keys follow the same
   * absent-means-untouched rule one level down, so saving the details card
   * cannot blank an address nobody edited.
   *
   * `locales` is a list for the same reason (**B51-004**): the languages card
   * sends every language the store publishes in, because a language is either
   * on the list or it is not — there is no per-entry patch.
   */
  patch: Record<
    string,
    string | null | readonly string[] | Record<string, string | null>
  >,
): Promise<StoreProfileResult> {
  try {
    const response = await apiFetch<StoreProfileDto>('/auth/store-profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    /**
     * The whole store, not just the settings screen.
     *
     * The name is in the admin header and in the store switcher, so a rename
     * that only refreshed this page would leave the old name on screen
     * everywhere else until something else happened to reload.
     */
    revalidatePath(`/store/${handle}`, 'layout');
    return { ok: true, data: response.data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save the store profile.' };
  }
}
