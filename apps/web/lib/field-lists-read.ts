/**
 * Web · lib/field-lists-read.ts
 * Reads what a list can be narrowed by. A list still opens without it.
 * Layer: web/lib.
 */

import type { FieldOwner } from '@deservefirst/contracts';

import { apiFetch } from './api';
import { customFields } from './content-admin-read';
import { fieldName } from './custom-field-form';
import { NO_FIELD_LIST, type FieldListData } from './field-lists';

/** `article`, `page`, or a content type's id. */
export async function fieldListOf(scope: string): Promise<FieldListData> {
  try {
    const { data } = await apiFetch<FieldListData>(`/content/field-lists/${encodeURIComponent(scope)}`);
    return data;
  } catch {
    return NO_FIELD_LIST;
  }
}

/** The fields a selection of posts or pages can be given a value in. */
export async function editableFields(owner: FieldOwner) {
  const form = await customFields(owner);
  return (form?.definitions ?? []).map((field) => ({
    name: fieldName(field),
    label: field.name,
    type: field.type,
    description: field.description,
    contentTypeId: field.contentTypeId,
  }));
}
