'use server';

/**
 * Web · app/actions/webhooks.ts
 * Removing and re-sending webhook endpoints. Adding one is in
 * ./webhook-registration, because it alone returns a secret.
 * Layer: web/actions.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { revalidatePath } from 'next/cache';

import { apiFetch } from '../../lib/api';

export interface WebhookResult<T> {
  readonly ok: boolean;
  readonly data?: T;
  readonly error?: string;
}

function failure(error: unknown): { ok: false; error: string } {
  return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
}

export async function removeWebhook(handle: string, id: string): Promise<WebhookResult<null>> {
  try {
    await apiFetch(`/platform/webhooks/${id}`, { method: 'DELETE' });
    revalidatePath(settingsPaths.webhooks(handle));
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Sends a delivery again.
 *
 * Offered for delivered rows too, not just dead ones: the common real reason to
 * replay is that the receiver returned 200 and then lost the event, which looks
 * like success from this side.
 */
export async function replayDelivery(handle: string, id: string): Promise<WebhookResult<null>> {
  try {
    await apiFetch(`/platform/webhook-deliveries/${id}/replay`, { method: 'POST' });
    revalidatePath(settingsPaths.webhooks(handle));
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
