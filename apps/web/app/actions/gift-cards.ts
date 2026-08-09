'use server';

/**
 * Web · app/actions/gift-cards.ts
 * Gift cards, from the merchant's side.
 *
 * `issueGiftCard` is the one action in the admin that hands back a secret. It
 * returns the code to the caller and nothing writes it anywhere — no cache, no
 * revalidated payload, no log line. The screen shows it once and it is gone,
 * because the platform genuinely cannot produce it again.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface GiftCardResult {
  readonly ok: boolean;
  readonly error?: string;
}

/** What `issue` gives back — the card, and its code for this one moment. */
export interface IssuedResult extends GiftCardResult {
  readonly code?: string;
  readonly lastFour?: string;
}

async function call(
  handle: string,
  path: string,
  body: Record<string, unknown>,
): Promise<GiftCardResult> {
  try {
    await apiFetch(`/gift-cards${path}`, { method: 'POST', body: JSON.stringify(body) });
    revalidatePath(`/store/${handle}/gift_cards`);
    return { ok: true };
  } catch (error) {
    // The API's own sentence — it already names the rule that failed.
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That did not work.' };
  }
}

export async function issueGiftCard(
  handle: string,
  input: {
    initialBalanceMinor: number;
    currency: string;
    expiresAt: string | null;
    customerId: string | null;
    note: string | null;
  },
): Promise<IssuedResult> {
  try {
    const response = await apiFetch<{ code: string; lastFour: string }>('/gift-cards', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(`/store/${handle}/gift_cards`);
    return { ok: true, code: response.data.code, lastFour: response.data.lastFour };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That did not work.' };
  }
}

export async function setGiftCardDisabled(
  handle: string,
  id: string,
  disabled: boolean,
): Promise<GiftCardResult> {
  return call(handle, `/${id}/disabled`, { disabled });
}

export async function adjustGiftCardBalance(
  handle: string,
  id: string,
  balanceMinor: number,
): Promise<GiftCardResult> {
  return call(handle, `/${id}/balance`, { balanceMinor });
}
