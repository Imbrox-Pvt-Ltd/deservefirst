'use server';

/**
 * Web · app/actions/custom-fields.ts
 * Adding, changing and deleting a store's own fields.
 *
 * Each answers with the refusal's key and the field it is about, and none of
 * them draws the page again: the form keeps what was typed.
 * Layer: web/actions.
 */

import type { CustomFieldDefinition, FieldOwner } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { EntryChoice, FieldFormData } from '../../lib/custom-field-form';

const PATH = '/content/field-definitions';

async function write<T>(path: string, method: string, body: unknown): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method, body: JSON.stringify(body) });
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

export async function saveFieldDefinition(
  target: { readonly id: string; readonly version: number } | null,
  field: Readonly<Record<string, unknown>>,
): Promise<ContentResult<CustomFieldDefinition>> {
  return target
    ? write(`${PATH}/${encodeURIComponent(target.id)}`, 'PATCH', { version: target.version, ...field })
    : write(PATH, 'POST', field);
}

export async function deleteFieldDefinition(id: string): Promise<ContentResult<{ deleted: true }>> {
  return write(`${PATH}/${encodeURIComponent(id)}`, 'DELETE', {});
}

/** One record's fields as they now stand, after something other than the form changed them. */
export async function readFieldForm(owner: FieldOwner, id: string): Promise<ContentResult<FieldFormData>> {
  try {
    const { data } = await apiFetch<FieldFormData>(`/content/custom-fields/${owner}/${encodeURIComponent(id)}`);
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

/** Entries of one content type to choose from. */
export async function findEntries(
  contentTypeId: string,
  search: string,
): Promise<ContentResult<readonly EntryChoice[]>> {
  try {
    const { data } = await apiFetch<readonly EntryChoice[]>(
      `/content/metaobject-definitions/${encodeURIComponent(contentTypeId)}/choices?search=${encodeURIComponent(search)}`,
    );
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}
