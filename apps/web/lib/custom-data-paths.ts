/**
 * Web · lib/custom-data-paths.ts
 * Which custom data screen an address under Settings names.
 *
 * `custom_data`, `custom_data/article/metafields`, then `create` or a field's
 * id. Anything else names nothing, and is sent to the first of them.
 * Layer: web/lib.
 */

import { isFieldOwner, settingsPaths, type FieldOwner } from '@deservefirst/contracts';

export interface CustomDataView {
  readonly owner: FieldOwner;
  /** Null is the list, `create` a new field, anything else a field's id. */
  readonly field: string | null;
}

/** Undefined for an address that is not one of these. Null is the first screen. */
export function customDataView(rest: readonly string[]): CustomDataView | null | undefined {
  if (rest.length === 0) return null;
  const [owner, word, field, ...more] = rest;
  if (!isFieldOwner(owner) || word !== 'metafields' || more.length > 0) return undefined;
  return { owner, field: field ?? null };
}

export const fieldPath = (handle: string, owner: FieldOwner, id: string): string =>
  `${settingsPaths.entityMetafields(handle, owner)}/${id}`;
