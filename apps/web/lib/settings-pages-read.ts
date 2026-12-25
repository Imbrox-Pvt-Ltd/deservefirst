/**
 * Web · lib/settings-pages-read.ts
 * Reads what a page inside General shows. Layer: web/lib (server).
 */

import type { ActivityPage, StoreBrandDto } from '@deservefirst/contracts';

import { apiFetch } from './api';
import type { FieldFormData } from './custom-field-form';
import { askedOfLog, type GeneralPage, type SettingsPage } from './settings-pages';

/** Throws what the API answered, for the caller to tell "no" from "no answer". */
export async function readGeneralPage(
  page: GeneralPage,
  { storeId, permissions, query }: {
    readonly storeId: string;
    readonly permissions: readonly string[];
    readonly query: Readonly<Record<string, string | string[] | undefined>>;
  },
): Promise<SettingsPage> {
  if (page === 'metafields') {
    const { data } = await apiFetch<FieldFormData>(`/content/custom-fields/shop/${encodeURIComponent(storeId)}`);
    return { kind: page, shopId: storeId, fields: data, mayDefine: permissions.includes('content.definitions.manage') };
  }
  if (page === 'branding') {
    const { data } = await apiFetch<StoreBrandDto>('/auth/store-brand');
    return { kind: page, brand: data, mayChooseFiles: permissions.includes('files.read') };
  }
  const { only, path } = askedOfLog(query);
  const { data } = await apiFetch<ActivityPage>(path);
  return { kind: page, log: data, only, exportFailed: query.export === 'failed' };
}
