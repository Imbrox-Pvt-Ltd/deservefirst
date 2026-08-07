'use server';

/**
 * Web · app/actions/stores.ts
 * Opening a store.
 * Layer: web/actions.
 */

import { apiFetch } from '../../lib/api';

export async function createStore(input: {
  name: string;
  handle: string;
}): Promise<{ ok: boolean; handle?: string; error?: string }> {
  try {
    const response = await apiFetch<{ handle: string }>('/stores', {
      method: 'POST',
      body: JSON.stringify({ ...input, type: 'live' }),
    });
    return { ok: true, handle: response.data.handle };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'The request failed' };
  }
}
