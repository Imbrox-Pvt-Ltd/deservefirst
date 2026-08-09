'use server';

/**
 * Web · app/actions/catalogs.ts
 * Server actions for the catalogs a partner organisation offers.
 *
 * Status is its own action rather than a field on the save, mirroring the
 * service: publishing is a promise to the merchants a catalog was built for,
 * and a generic form save must not be able to make it by accident.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { developerPaths } from '@deservefirst/contracts';

import { ApiError, apiFetch } from '../../lib/api';
import type { CatalogDto } from '../../lib/types';

export interface CatalogActionResult {
  readonly ok: boolean;
  readonly data?: CatalogDto;
  readonly error?: string;
  /** Which field the refusal was about, so the form can point at it. */
  readonly field?: string;
}

function refusal(error: unknown): CatalogActionResult {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, field: error.problems[0]?.pointer };
  }
  return { ok: false, error: 'Something went wrong. Try again.' };
}

function refresh(orgId: string, id?: string): void {
  revalidatePath(developerPaths.catalogs(orgId));
  if (id) revalidatePath(developerPaths.catalog(orgId, id));
}

export async function createCatalog(
  orgId: string,
  input: { name: string; description?: string },
): Promise<CatalogActionResult> {
  try {
    const response = await apiFetch<CatalogDto>(`/partners/${orgId}/catalogs`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    refresh(orgId);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

export async function renameCatalog(
  orgId: string,
  id: string,
  input: { name: string; description?: string },
): Promise<CatalogActionResult> {
  try {
    const response = await apiFetch<CatalogDto>(`/partners/${orgId}/catalogs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    refresh(orgId, id);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

export async function setCatalogStatus(
  orgId: string,
  id: string,
  status: 'draft' | 'published' | 'archived',
): Promise<CatalogActionResult> {
  try {
    const response = await apiFetch<CatalogDto>(`/partners/${orgId}/catalogs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    refresh(orgId, id);
    return { ok: true, data: response.data };
  } catch (error) {
    return refusal(error);
  }
}

export async function deleteCatalog(orgId: string, id: string): Promise<CatalogActionResult> {
  try {
    await apiFetch(`/partners/${orgId}/catalogs/${id}`, { method: 'DELETE' });
    refresh(orgId, id);
    return { ok: true };
  } catch (error) {
    return refusal(error);
  }
}

/**
 * The lines a partner offers in a catalog.
 *
 * A line is the partner's OWN description — title, code, price — not a pointer
 * at a merchant's product. Products belong to a store, a catalog belongs to the
 * organisation, and reaching across that is a tenant boundary rather than a
 * join somebody forgot to write.
 */
export async function addCatalogItem(
  orgId: string,
  catalogId: string,
  input: { title: string; sku?: string; priceAmount?: string; priceCurrency?: string; note?: string },
): Promise<CatalogActionResult> {
  try {
    await apiFetch(`/partners/${orgId}/catalogs/${catalogId}/items`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath(`/dashboard/${orgId}/catalogs/${catalogId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not add that line.' };
  }
}

export async function removeCatalogItem(
  orgId: string,
  catalogId: string,
  itemId: string,
): Promise<CatalogActionResult> {
  try {
    await apiFetch(`/partners/${orgId}/catalogs/${catalogId}/items/${itemId}`, { method: 'DELETE' });
    revalidatePath(`/dashboard/${orgId}/catalogs/${catalogId}`);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: 'Could not remove that line.' };
  }
}
