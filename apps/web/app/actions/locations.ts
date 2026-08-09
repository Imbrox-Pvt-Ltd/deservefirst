'use server';

/**
 * Web · app/actions/locations.ts
 * Creating, editing and archiving the places stock lives.
 *
 * Archiving is its own action, matching its own endpoint: it is the one change
 * with an effect past the record — stock stops being counted, and a store can
 * lose its ability to ship — so a form save must not be able to cause it.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch } from '../../lib/api';

export interface LocationResult {
  readonly ok: boolean;
  readonly error?: string;
}

const refresh = (handle: string) => revalidatePath(`/store/${handle}/settings/locations`);

function failed(error: unknown): LocationResult {
  if (error instanceof ApiError) return { ok: false, error: error.message };
  return { ok: false, error: 'That did not work.' };
}

export async function createLocation(
  handle: string,
  input: { name: string; address: string | null; countryCode: string; fulfilsOrders: boolean },
): Promise<LocationResult> {
  try {
    await apiFetch('/inventory/locations', { method: 'POST', body: JSON.stringify(input) });
    refresh(handle);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function saveLocation(
  handle: string,
  id: string,
  version: number,
  patch: { name?: string; address?: string | null; countryCode?: string; fulfilsOrders?: boolean },
): Promise<LocationResult> {
  try {
    await apiFetch(`/inventory/locations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ version, ...patch }),
    });
    refresh(handle);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}

export async function setLocationArchived(
  handle: string,
  id: string,
  version: number,
  archived: boolean,
): Promise<LocationResult> {
  try {
    await apiFetch(`/inventory/locations/${id}/archive`, {
      method: 'POST',
      body: JSON.stringify({ version, archived }),
    });
    refresh(handle);
    return { ok: true };
  } catch (error) {
    return failed(error);
  }
}
