'use server';

/**
 * Web · app/actions/signup-policy.ts
 * Changing who may create an account. The API decides whether this person may.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { SignupPolicy } from '../../lib/sign-in-methods';

export async function setSignupPolicy(
  policy: SignupPolicy,
): Promise<{ readonly ok: true } | ({ readonly ok: false } & ReturnType<typeof refusal>)> {
  try {
    await apiFetch('/platform/signup-policy', { method: 'POST', body: JSON.stringify({ policy }) });
    revalidatePath('/platform/users');
    return { ok: true };
  } catch (error) {
    return { ok: false, ...refusal(error) };
  }
}
