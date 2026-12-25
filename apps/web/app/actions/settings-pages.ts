'use server';

/**
 * Web · app/actions/settings-pages.ts
 * Saves the pages inside General and Organization: the shop's own fields, the
 * brand, and one company. Each answers with the refusal's key and the field it
 * is about, so the form keeps what was typed.
 * Layer: web/actions.
 */

import type { StoreBrandDto } from '@deservefirst/contracts';

import type { OrganizationProfileDto } from '../../components/OrganizationDetails';
import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { FieldValues } from '../../lib/custom-field-form';

async function patch<T>(path: string, body: unknown, method = 'PATCH'): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method, body: JSON.stringify(body) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

export async function saveShopFields(fields: FieldValues): Promise<ContentResult<{ values: FieldValues }>> {
  return patch('/content/shop-fields', { fields });
}

export async function saveStoreBrand(changes: Readonly<Record<string, unknown>>): Promise<ContentResult<StoreBrandDto>> {
  return patch('/auth/store-brand', changes);
}

export async function saveBusinessEntity(
  id: string,
  changes: Readonly<Record<string, string | null>>,
): Promise<ContentResult<OrganizationProfileDto>> {
  return patch(`/auth/organization/entities/${encodeURIComponent(id)}`, changes);
}

export async function archiveBusinessEntity(id: string, archived: boolean): Promise<ContentResult<OrganizationProfileDto>> {
  return patch(`/auth/organization/entities/${encodeURIComponent(id)}/archive`, { archived }, 'POST');
}
