'use server';

/**
 * Web · app/actions/platform-tenancy.ts
 * Suspending and reactivating a store or a person.
 *
 * Returns the refusal as a catalogue key and its values, so the dialog can say
 * it in the operator's language. The API decides everything; this only carries.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';

export type SuspensionResult =
  | { readonly ok: true }
  | ({ readonly ok: false } & ReturnType<typeof refusal>);

export async function setTenancySuspension(
  subject: 'stores' | 'users',
  id: string,
  input: { suspend: boolean; reason: string },
): Promise<SuspensionResult> {
  try {
    await apiFetch(`/platform/${subject}/${encodeURIComponent(id)}/suspension`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/platform/stores', 'layout');
    revalidatePath('/platform/users');
    return { ok: true };
  } catch (error) {
    return { ok: false, ...refusal(error) };
  }
}
