'use server';

/**
 * Web · app/actions/ads.ts
 * Campaign requests, from the partner's side.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface AdsResult {
  readonly ok: boolean;
  readonly error?: string;
}

async function call(partnerId: string, path: string, body: Record<string, unknown>): Promise<AdsResult> {
  try {
    await apiFetch(`/partners/${partnerId}/ads${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    revalidatePath(`/partners/${partnerId}/ads`);
    return { ok: true };
  } catch (error) {
    // The API's own sentence — it already names the app, the placement or the
    // dates that were wrong.
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'That did not work.' };
  }
}

export async function createCampaign(
  partnerId: string,
  input: {
    name: string;
    appId: string;
    placement: string;
    startsOn: string | null;
    endsOn: string | null;
    note: string | null;
  },
) {
  return call(partnerId, '', input);
}

export async function submitCampaign(partnerId: string, id: string) {
  return call(partnerId, `/${id}/submit`, {});
}

export async function withdrawCampaign(partnerId: string, id: string) {
  return call(partnerId, `/${id}/withdraw`, {});
}
