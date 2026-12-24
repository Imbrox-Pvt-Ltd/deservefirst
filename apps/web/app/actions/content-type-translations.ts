'use server';

/**
 * Web · app/actions/content-type-translations.ts
 * The names of a content type and of its fields in another language.
 * Layer: web/actions.
 */

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { ProductTranslationsDto } from '../../lib/types';

const pathOf = (id: string) => `/content/metaobject-definitions/${encodeURIComponent(id)}/translations`;

export async function readTypeTranslations(id: string, locale: string): Promise<ContentResult<ProductTranslationsDto>> {
  try {
    const { data } = await apiFetch<ProductTranslationsDto>(`${pathOf(id)}?${new URLSearchParams({ locale }).toString()}`);
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

export async function saveTypeTranslations(
  id: string,
  locale: string,
  values: Record<string, string>,
  revisions?: Record<string, string>,
): Promise<ContentResult<ProductTranslationsDto>> {
  try {
    const { data } = await apiFetch<ProductTranslationsDto>(pathOf(id), { method: 'PATCH', body: JSON.stringify({ locale, values, revisions }) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}
