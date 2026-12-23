/**
 * Content · domain/value-refusal.ts
 * Where a value sits, and how it is refused there.
 * Layer: domain (pure).
 */

import type { CustomFieldType, FieldRules } from '@deservefirst/contracts';

import { ContentInvariantError, type ContentRefusal } from './content';

/** Where a value sits: what the merchant calls it, its kind and rules, and how a form finds it. */
export interface ValueTarget {
  readonly name: string;
  readonly type: CustomFieldType;
  readonly pointer: string;
  readonly rules?: FieldRules;
}

/** The refusal names the field, and points at it so a form can say it beside it. */
export function valueRefusal(
  target: Pick<ValueTarget, 'name' | 'pointer'>,
  detail: string,
  reason: ContentRefusal,
  params: Readonly<Record<string, string | number>> = {},
): ContentInvariantError {
  return new ContentInvariantError(target.pointer, `"${target.name}" ${detail}`, reason, {
    field: target.name,
    ...params,
  });
}
