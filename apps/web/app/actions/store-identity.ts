'use server';

/**
 * Web · app/actions/store-identity.ts
 * Saves the store's own record from Settings, with a refusal the reader can
 * read: the API's reason in their language, and not its English sentence.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { StoreAddressDto, StoreProfileDto } from '../../lib/types';
import type { StaffResult } from './staff';

/** Only what is in it is touched. The address and the languages are each sent whole. */
export interface StoreIdentityPatch {
  readonly name?: string | null;
  readonly contactEmail?: string | null;
  readonly contactPhone?: string | null;
  readonly timeZone?: string | null;
  readonly baseCurrency?: string | null;
  readonly defaultLocale?: string;
  readonly locales?: readonly string[];
  readonly address?: StoreAddressDto;
}

export async function saveStoreIdentity(
  handle: string,
  patch: StoreIdentityPatch,
): Promise<StaffResult & { readonly data?: StoreProfileDto }> {
  try {
    const { data } = await apiFetch<StoreProfileDto>('/auth/store-profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    // The whole store: its name is in the frame and in the store menu too.
    revalidatePath(`/store/${handle}`, 'layout');
    return { ok: true, data };
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
}
