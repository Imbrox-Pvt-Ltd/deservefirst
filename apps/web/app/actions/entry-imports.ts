'use server';

/**
 * Web · app/actions/entry-imports.ts
 * Entries of a content type, out to a file and in from one.
 * Layer: web/actions.
 */

import { LIST_QUERY_PARAMS, type EntryExportDto, type EntryImportDto } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body: unknown = {}): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, method === 'GET' ? {} : { method, body: JSON.stringify(body) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

const typePath = (id: string) => `/content/metaobject-definitions/${encodeURIComponent(id)}`;
const importPath = (id: string) => `/content/entry-imports/${encodeURIComponent(id)}`;

/** One piece, narrowed as the list it was asked from. Again with `after` until there is none. */
export async function exportEntries(typeId: string, search: string, after: string | null): Promise<ContentResult<EntryExportDto>> {
  const query = new URLSearchParams(search);
  for (const name of [LIST_QUERY_PARAMS.before, LIST_QUERY_PARAMS.cursor, LIST_QUERY_PARAMS.limit]) query.delete(name);
  if (after !== null) query.set(LIST_QUERY_PARAMS.cursor, after);
  return call(`${typePath(typeId)}/entries/export?${query.toString()}`);
}

export async function exportColumns(typeId: string): Promise<ContentResult<EntryExportDto>> {
  return call(`${typePath(typeId)}/entries/columns`);
}

export async function startImport(typeId: string, csv: string, fileName: string): Promise<ContentResult<EntryImportDto>> {
  return call(`${typePath(typeId)}/imports`, 'POST', { csv, fileName });
}

export async function readImport(id: string): Promise<ContentResult<EntryImportDto>> {
  return call(`${importPath(id)}/detail`);
}

export async function recentImports(typeId: string): Promise<ContentResult<readonly EntryImportDto[]>> {
  return call(`${typePath(typeId)}/imports`);
}

/** The version is the preview somebody looked at. */
export async function confirmImport(id: string, version: number): Promise<ContentResult<EntryImportDto>> {
  return call(`${importPath(id)}/confirm`, 'POST', { version });
}

export async function cancelImport(id: string): Promise<ContentResult<EntryImportDto>> {
  return call(`${importPath(id)}/cancel`, 'POST');
}

export async function undoImport(id: string): Promise<ContentResult<EntryImportDto>> {
  return call(`${importPath(id)}/undo`, 'POST');
}
