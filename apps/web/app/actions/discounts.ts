'use server';

/**
 * Web · app/actions/discounts.ts
 * Discount codes, from the merchant's side.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface DiscountResult {
  readonly ok: boolean;
  readonly error?: string;
}

async function call(handle: string, path: string, body: Record<string, unknown>): Promise<DiscountResult> {
  try {
    await apiFetch(`/discounts${path}`, { method: 'POST', body: JSON.stringify(body) });
    revalidatePath(`/store/${handle}/discounts`);
    return { ok: true };
  } catch (error) {
    // The API's own sentence — it already names the rule that failed.
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That did not work.' };
  }
}

export async function createDiscount(
  handle: string,
  input: {
    code: string;
    kind: string;
    value: number;
    currency: string | null;
    startsAt: string | null;
    endsAt: string | null;
    minimumSubtotalMinor: number | null;
    usageLimit: number | null;
  },
) {
  return call(handle, '', input);
}

export async function setDiscountStatus(handle: string, id: string, status: string) {
  return call(handle, `/${id}/status`, { status });
}
