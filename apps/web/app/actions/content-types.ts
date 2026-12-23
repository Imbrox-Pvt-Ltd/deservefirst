'use server';

/**
 * Web · app/actions/content-types.ts
 * Deleting an entry, and a content type with the entries in it.
 * Layer: web/actions.
 */

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

async function remove(path: string): Promise<ContentResult<{ deleted: true }>> {
  try {
    const { data } = await apiFetch<{ deleted: true }>(path, { method: 'DELETE' });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

export async function deleteEntry(id: string): Promise<ContentResult<{ deleted: true }>> {
  return remove(`/content/metaobjects/${encodeURIComponent(id)}`);
}

/** `entries` is how many the question named. The API refuses if there are others by now. */
export async function deleteContentType(id: string, entries: number): Promise<ContentResult<{ deleted: true }>> {
  return remove(`/content/metaobject-definitions/${encodeURIComponent(id)}?entries=${entries}`);
}
