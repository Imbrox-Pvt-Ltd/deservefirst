'use server';

/**
 * Web · app/actions/webhook-registration.ts
 * Adding a webhook endpoint, and saying why one was refused in the reader's
 * own language.
 *
 * The only action in the admin that returns a secret. It goes straight back to
 * the caller and is stored nowhere on this side: the screen shows it once.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';

export interface AddedWebhook {
  readonly ok: boolean;
  readonly data?: { readonly id: string; readonly secret: string };
  /** An i18n key when the API gave one, and its own words otherwise. */
  readonly error?: string;
}

export async function addWebhook(
  handle: string,
  input: { eventType: string; url: string },
): Promise<AddedWebhook> {
  try {
    const { data } = await apiFetch<{ id: string; secret: string }>('/platform/webhooks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(settingsPaths.webhooks(handle));
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: refusal(error).message };
  }
}
