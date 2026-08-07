'use server';

/**
 * Web · app/actions/commerce-settings.ts
 * Turning shipping rates and payment methods on and off.
 *
 * Only the toggle and the delete. Creating a rate or a method is a form with
 * real rules — currencies, zones, instructions that a customer will be asked to
 * follow — and half of one would be worse than none.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch } from '../../lib/api';

type Result = { ok: boolean; error?: string };

async function patch(path: string, body: unknown, handle: string): Promise<Result> {
  try {
    await apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) });
    revalidatePath(`/store/${handle}/settings/shipping`);
    revalidatePath(`/store/${handle}/settings/payments`);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}

export async function setShippingRateActive(
  handle: string,
  id: string,
  active: boolean,
): Promise<Result> {
  return patch(`/delivery/shipping-rates/${encodeURIComponent(id)}`, { active }, handle);
}

export async function setPaymentMethodActive(
  handle: string,
  id: string,
  active: boolean,
): Promise<Result> {
  return patch(`/payments/payment-methods/${encodeURIComponent(id)}`, { active }, handle);
}
