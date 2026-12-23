'use server';

/**
 * Web · app/actions/store-access.ts
 * Opening a store, making it private, and its password and visitor message.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface StoreAccessResult {
  readonly ok: boolean;
  /** A catalogue key, or absent when only the server's own words exist. */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
  readonly error?: string;
}

export async function saveStoreAccess(
  handle: string,
  input: {
    state?: 'private' | 'open';
    /** Null removes the password; absent leaves it. */
    password?: string | null;
    message?: string;
    /** What this screen was drawn from; a newer one is not overwritten. */
    expectedVersion: number;
  },
): Promise<StoreAccessResult> {
  try {
    await apiFetch('/storefront/access', { method: 'PUT', body: JSON.stringify(input) });
    revalidatePath(`/store/${handle}`, 'layout');
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
    return { ok: false, reason: 'state.saveFailed' };
  }
}
