'use server';

/**
 * Web · app/actions/policies.ts
 * Writing the store's legal pages.
 *
 * Revalidates the settings path so the "On your storefront" badge reflects the
 * save — that badge is derived from whether the body is empty, and a stale one
 * would tell a merchant their refund policy is live when it is not.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface PolicyResult {
  readonly ok: boolean;
  readonly error?: string;
}

export async function savePolicy(
  handle: string,
  kind: string,
  patch: { title?: string; body?: string },
): Promise<PolicyResult> {
  try {
    await apiFetch(`/content/policies/${kind}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    revalidatePath(`/store/${handle}/settings/policies`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not save that policy.' };
  }
}
