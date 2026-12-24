'use server';

/**
 * Web · app/actions/partner-stores.ts
 * A partner opens a development store of their own.
 *
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

export async function createDevelopmentStore(
  partnerId: string,
  input: { readonly name: string; readonly handle: string },
): Promise<ContentResult<{ readonly id: string }>> {
  try {
    const { data } = await apiFetch<{ id: string }>('/stores', {
      method: 'POST',
      body: JSON.stringify({ name: input.name, handle: input.handle, type: 'development', partnerId }),
    });
    revalidatePath(`/dashboard/${partnerId}/stores`);
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return refusedWrite(error);
  }
}
