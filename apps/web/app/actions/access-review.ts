'use server';

/**
 * Web · app/actions/access-review.ts
 * Letting others back into the stores of a kept account, or ending their access.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';

export interface ReviewResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export async function decideAccess(ids: readonly string[], allow: boolean): Promise<ReviewResult> {
  try {
    await apiFetch('/auth/access-review', { method: 'POST', body: JSON.stringify({ ids, allow }) });
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
  // The notice about it is above every screen.
  revalidatePath('/', 'layout');
  return { ok: true };
}
