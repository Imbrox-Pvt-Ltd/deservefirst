'use server';

/**
 * Web · app/actions/custom-fields.ts
 * A store's own fields, and the content types and entries they point at.
 *
 * Each answers with the refusal's key and the field it is about, and none of
 * them draws the page again: the form keeps what was typed.
 * Layer: web/actions.
 */

import type { CustomFieldDefinition, FieldOwner } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';
import type { EntryChoice, FieldFormData, RecordChoiceKind } from '../../lib/custom-field-form';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../lib/types';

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

/** A content type's name, fields, and the field its entries are named by. */
export async function saveContentType(
  target: { readonly id: string; readonly version: number },
  patch: Readonly<Record<string, unknown>>,
): Promise<ContentResult<MetaobjectDefinitionDto>> {
  return write(`/content/metaobject-definitions/${encodeURIComponent(target.id)}`, 'PATCH', { version: target.version, ...patch });
}

export async function saveEntryForm(
  target: { readonly id: string; readonly version: number } | null,
  entry: Readonly<Record<string, unknown>>,
): Promise<ContentResult<MetaobjectEntryDto>> {
  return target
    ? write(`/content/metaobjects/${encodeURIComponent(target.id)}`, 'PATCH', { version: target.version, ...entry })
    : write('/content/metaobjects', 'POST', entry);
}

/** One record's fields as they now stand, after something other than the form changed them. */
export async function readFieldForm(owner: FieldOwner, id?: string): Promise<ContentResult<FieldFormData>> {
  try {
    const { data } = await apiFetch<FieldFormData>(`/content/custom-fields/${owner}${id ? `/${encodeURIComponent(id)}` : ''}`);
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

async function read<T>(path: string): Promise<ContentResult<T>> {
  try {
    const { data } = await apiFetch<T>(path);
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
}

/** Entries of one content type to choose from. */
export async function findEntries(contentTypeId: string, search: string): Promise<ContentResult<readonly EntryChoice[]>> {
  return read(`/content/metaobject-definitions/${encodeURIComponent(contentTypeId)}/choices?search=${encodeURIComponent(search)}`);
}

/** Pages, posts or blogs to choose from. */
export async function findRecords(kind: RecordChoiceKind, search: string): Promise<ContentResult<readonly EntryChoice[]>> {
  return read(`/content/field-choices/${encodeURIComponent(kind)}?search=${encodeURIComponent(search)}`);
}

/** The content types there are, for a field that may point into any of them. */
export async function findContentTypes(): Promise<ContentResult<readonly { readonly id: string; readonly name: string }[]>> {
  return read('/content/metaobject-definitions?limit=250');
}

export async function createContentType(type: Readonly<Record<string, unknown>>): Promise<ContentResult<MetaobjectDefinitionDto>> {
  return write('/content/metaobject-definitions', 'POST', type);
}

/** Every field of one kind of record, in the order its form shows them. */
export async function arrangeFields(
  owner: FieldOwner,
  ids: readonly string[],
): Promise<ContentResult<readonly CustomFieldDefinition[]>> {
  return write(`/content/custom-fields/${owner}/order`, 'PUT', { ids });
}

/**
 * What a removed field still holds, destroyed. `records` is how many the
 * question named; the API refuses when there are others by now.
 */
export async function eraseHiddenValues(
  from: { readonly owner: FieldOwner } | { readonly contentTypeId: string },
  field: string,
  records: number,
): Promise<ContentResult<{ deleted: true }>> {
  const place = 'owner' in from
    ? `/content/hidden-fields/${from.owner}`
    : `/content/metaobject-definitions/${encodeURIComponent(from.contentTypeId)}/hidden-fields`;
  return write(`${place}/${encodeURIComponent(field)}?records=${records}`, 'DELETE', {});
}
