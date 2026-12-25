'use server';

/**
 * Web · app/actions/store-email.ts
 * Confirming the store's email address: asking for the link from the settings,
 * and following it, which needs no account.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import { askAuth, type AuthRefusal } from '../../lib/auth-call';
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

export interface StoreEmailLink {
  readonly store: string;
  readonly token: string;
}

export type StoreEmailFound = { readonly ok: true; readonly storeName: string; readonly email: string } | AuthRefusal;

/** `look` spends nothing. */
export async function storeEmailLink(step: 'look' | 'confirm', link: StoreEmailLink): Promise<StoreEmailFound> {
  const answer = await askAuth<{ storeName: string; email: string }>(
    step === 'confirm' ? '/auth/store-email/confirm' : '/auth/store-email/look',
    { body: { store: link.store, token: link.token } },
  );
  return answer.ok ? { ok: true, ...answer.data } : answer;
}
