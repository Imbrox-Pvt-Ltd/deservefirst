/**
 * Content · domain/field-type-change.ts
 * Whether what a field already holds can be held by another kind of field.
 *
 * A value fits when nothing in it is lost or invented: "12" is a number, "about
 * 12" is not, and formatted text is never plain text. What a field's rules say
 * is not asked here. Like any rule made stricter, they apply at the next save.
 * Layer: domain (pure).
 */

import { isListKind, itemKind, type CustomFieldType } from '@deservefirst/contracts';

import { ContentInvariantError, type MetaobjectEntry, type MetaobjectFieldDefinition } from './content';
import { checkedValue, readFieldValue } from './custom-field-values';
import { entryTarget } from './entry-values';

export interface FieldTypeChange {
  readonly from: CustomFieldType;
  readonly to: MetaobjectFieldDefinition;
}

/** Kinds kept as one piece of text, which another of them may be able to hold. */
const PLAIN = new Set(['single_line_text', 'multi_line_text', 'integer', 'decimal', 'date', 'date_time', 'url', 'color']);

export function fieldTypeChanges(
  before: readonly MetaobjectFieldDefinition[],
  after: readonly MetaobjectFieldDefinition[],
): readonly FieldTypeChange[] {
  const was = new Map(before.map(({ key, type }) => [key, type]));
  return after.flatMap((to) => {
    const from = was.get(to.key);
    return from && from !== to.type ? [{ from, to }] : [];
  });
}

const mayHold = (from: string, to: string): boolean =>
  from === to || (PLAIN.has(from) && (PLAIN.has(to) || (to === 'rating' && (from === 'integer' || from === 'decimal'))));

/** The value as the new kind keeps it, undefined for nothing, or null when it does not fit. */
export function refitted({ from, to }: FieldTypeChange, value: unknown): { readonly value: unknown } | null {
  if (value === null || value === undefined) return { value: undefined };
  if (!mayHold(itemKind(from), itemKind(to.type))) return null;

  const items: readonly unknown[] = isListKind(from) ? (Array.isArray(value) ? value : []) : [value];
  const same = itemKind(from) === itemKind(to.type);
  const given = same ? items : items.map((item) => String(item));
  if (!isListKind(to.type) && given.length > 1) return null;

  // A rating's scale is part of its value; every other rule waits for the next save.
  const rules = itemKind(to.type) === 'rating' ? to.rules : undefined;
  try {
    const stored = checkedValue({ ...entryTarget(to), rules }, isListKind(to.type) ? given : given[0]);
    return { value: stored === null ? undefined : readFieldValue(to.type, stored) };
  } catch (error) {
    if (error instanceof ContentInvariantError) return null;
    throw error;
  }
}

/** An entry's values under the new kinds, and the fields whose value does not fit. */
export function refittedValues(changes: readonly FieldTypeChange[], values: MetaobjectEntry['values']) {
  const next: Record<string, unknown> = { ...values };
  const misfits: string[] = [];
  for (const change of changes) {
    const { key } = change.to;
    const fitted = refitted(change, values[key]);
    if (fitted === null) misfits.push(key);
    else if (fitted.value === undefined) delete next[key];
    else next[key] = fitted.value;
  }
  return { values: next, misfits };
}
