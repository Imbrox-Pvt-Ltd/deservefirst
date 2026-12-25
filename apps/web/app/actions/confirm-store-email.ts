'use server';

/**
 * Web · app/actions/confirm-store-email.ts
 * Following the link that confirms a store's email address. It needs no
 * account and no store: the link says which one.
 * Layer: web/actions.
 */

import { askAuth, type AuthRefusal } from '../../lib/auth-call';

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
