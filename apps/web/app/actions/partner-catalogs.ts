'use server';

/**
 * Web · app/actions/partner-catalogs.ts
 * Taking a partner's catalog into this store.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface AdoptResult {
  readonly ok: boolean;
  readonly created?: number;
  readonly error?: string;
}

export async function adoptPartnerCatalog(
  handle: string,
  partnerId: string,
  catalogId: string,
): Promise<AdoptResult> {
  try {
    const response = await apiFetch<{ created: number }>(
      `/catalogs/available/${partnerId}/${catalogId}/adopt`,
      { method: 'POST' },
    );
    // Both screens: the import list, and the products it just created.
    revalidatePath(`/store/${handle}/products/partner-catalogs`);
    revalidatePath(`/store/${handle}/products`);
    return { ok: true, created: response.data.created };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not import that catalog.' };
  }
}
