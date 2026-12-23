/**
 * Web · lib/field-lists.ts
 * What a list can be narrowed and sorted by, beyond its own columns.
 *
 * Every condition is a token in the list's address, so Back, a reload and a
 * shared link all show the same list.
 * Layer: web/lib.
 */

import { ANY_VALUE, itemKind, type FilterOperator, type FilterToken } from '@deservefirst/contracts';

export interface ListedField {
  /** `values.rating`, `fields.custom.rating`. */
  readonly token: string;
  readonly name: string;
  readonly type: string;
  readonly sortable: boolean;
  readonly operators: readonly FilterOperator[];
}

export interface FieldListData {
  readonly ready: boolean;
  readonly done: number;
  readonly total: number;
  /** Records whose value should be theirs alone and is not. */
  readonly repeated: number;
  readonly fields: readonly ListedField[];
}

export const NO_FIELD_LIST: FieldListData = { ready: true, done: 0, total: 0, repeated: 0, fields: [] };

export type FieldCondition = 'is' | 'isNot' | 'from' | 'to' | 'between' | 'any' | 'none';

/** What can be asked of one field. A picked record is asked for only as there or not. */
export function conditionsFor({ type, operators }: ListedField): readonly FieldCondition[] {
  if (itemKind(type).endsWith('_reference')) return ['any', 'none'];
  return [
    'is',
    ...(operators.includes(':!') ? (['isNot'] as const) : []),
    ...(operators.includes(':>=') ? (['from', 'to', 'between'] as const) : []),
    'any',
    'none',
  ];
}

export const valuesNeeded = (condition: FieldCondition): 0 | 1 | 2 =>
  condition === 'any' || condition === 'none' ? 0 : condition === 'between' ? 2 : 1;

/** The address has quotes of its own, and the index does without them. */
const plain = (value: string) => value.replaceAll('"', ' ').replace(/\s+/g, ' ').trim();

export function tokensFor(field: string, condition: FieldCondition, first: string, second = ''): readonly FilterToken[] {
  const token = (operator: FilterOperator, value: string): FilterToken => ({ field, operator, value: plain(value) });
  switch (condition) {
    case 'is': return [token(':', first)];
    case 'isNot': return [token(':!', first)];
    case 'from': return [token(':>=', first)];
    case 'to': return [token(':<=', first)];
    case 'between': return [token(':>=', first), token(':<=', second)];
    case 'any': return [token(':', ANY_VALUE)];
    case 'none': return [token(':!', ANY_VALUE)];
  }
}

const WORDS: Partial<Record<FilterOperator, FieldCondition>> = { ':': 'is', ':!': 'isNot', ':>=': 'from', ':<=': 'to' };

/** What the chip of one condition says. Null for a filter that is not about a field. */
export function chipFor(
  fields: readonly ListedField[],
  { field: token, operator, value }: FilterToken,
  t: (key: string, params?: Record<string, string | number>) => string,
): string | null {
  const field = fields.find((candidate) => candidate.token === token);
  const condition = value === ANY_VALUE ? (operator === ':!' ? 'none' : 'any') : WORDS[operator];
  if (!field || !condition) return null;
  const said = itemKind(field.type) === 'boolean' && condition === 'is' ? t(value === 'true' ? 'common.yes' : 'common.no') : value;
  return t(`fieldList.chip.${condition}`, { field: field.name, value: said });
}
