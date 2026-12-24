/**
 * Web · components/custom-fields/held-fields.ts
 * Which changes to a field published content already shows.
 *
 * The API decides. This only says it before somebody clicks.
 * Layer: web (pure).
 */

import type { HiddenFieldDto } from './HiddenFields';

export type FieldReach = 'draft' | 'scheduled' | 'live';

/** Whether adding this field takes back a deleted one that published content still fills. */
export const bringsBack = (
  hidden: readonly HiddenFieldDto[],
  field: { readonly namespace: string; readonly key: string; readonly type: string; readonly contentTypeId?: string | null },
): boolean =>
  hidden.some((one) =>
    one.namespace === field.namespace && one.key === field.key && one.type === field.type &&
    (one.contentTypeId ?? null) === (field.contentTypeId ?? null) && Boolean(one.published));
