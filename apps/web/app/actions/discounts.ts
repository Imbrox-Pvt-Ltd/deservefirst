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
  /**
   * The refusal's catalogue key and values (§4.9.4 / §9.24, **B66-005**).
   *
   * Forwarded rather than flattened to `error`, which is what this action did
   * until Batch 70 — the comment below used to say the API's sentence "already
   * names the rule that failed", and it did, in English, to a merchant who may
   * have chosen French. `error` stays as the fallback for a refusal from
   * somewhere else in the stack that has no key yet.
   */
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

async function call(handle: string, path: string, body: Record<string, unknown>): Promise<DiscountResult> {
  try {
    await apiFetch(`/discounts${path}`, { method: 'POST', body: JSON.stringify(body) });
    revalidatePath(`/store/${handle}/discounts`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, reason: error.reason, params: error.params };
    }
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
    usageLimit: number | string | null;
  },
) {
  return call(handle, '', input);
}

export async function setDiscountStatus(handle: string, id: string, status: string) {
  return call(handle, `/${id}/status`, { status });
}
