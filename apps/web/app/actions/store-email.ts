'use server';

/**
 * Web · app/actions/store-email.ts
 * Asking for the link that confirms the store's email address.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

/** Writes to the address that is saved. */
export async function askStoreEmail(handle: string): Promise<ContentResult<{ email: string }>> {
  try {
    const { data } = await apiFetch<{ email: string }>('/storefront/store-email/confirmation', { method: 'POST', body: '{}' });
    revalidatePath(settingsPaths.notifications(handle));
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}
