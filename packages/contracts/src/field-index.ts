/**
 * Contracts · field-index.ts
 * Which kinds of field a list can be narrowed or sorted by, and how it is asked.
 *
 * Shared because the API refuses by these rules, the field screens offer the
 * switches by them, and the lists write the same words into the address.
 * Layer: contracts (pure).
 */

import type { FilterOperator } from './list-query';

/** Where the index keeps a value, and so how it is compared. */
export type IndexedAs = 'text' | 'number' | 'date';

const KINDS: Readonly<Record<string, IndexedAs>> = {
  single_line_text: 'text',
  boolean: 'text',
  color: 'text',
  url: 'text',
  link: 'text',
  integer: 'number',
  decimal: 'number',
  rating: 'number',
  date: 'date',
  date_time: 'date',
  file_reference: 'text',
  metaobject_reference: 'text',
  page_reference: 'text',
  article_reference: 'text',
  blog_reference: 'text',
  mixed_reference: 'text',
};

const LIST = 'list.';
const SORTED = new Set(['single_line_text', 'integer', 'decimal', 'rating', 'date', 'date_time']);
const UNIQUE = new Set(['single_line_text', 'url', 'integer']);

export const isListKind = (type: string): boolean => type.startsWith(LIST);
export const itemKind = (type: string): string => (isListKind(type) ? type.slice(LIST.length) : type);

/** Null for a kind that is too long or too loose to look things up by. */
export const indexedAs = (type: string): IndexedAs | null =>
  Object.hasOwn(KINDS, itemKind(type)) ? KINDS[itemKind(type)]! : null;

export const canFilterBy = (type: string): boolean => indexedAs(type) !== null;
/** One value has a place in an order; a list of them does not. */
export const canSortBy = (type: string): boolean => SORTED.has(type);
export const canBeUnique = (type: string): boolean => UNIQUE.has(type);

/**
 * A field in a list's address: `values.rating` for an entry's own field,
 * `fields.custom.rating` for one a store added to its posts, pages or blogs.
 */
export const ENTRY_FIELD_PREFIX = 'values.';
export const RECORD_FIELD_PREFIX = 'fields.';

export const isFieldToken = (name: string): boolean =>
  name.startsWith(ENTRY_FIELD_PREFIX) || name.startsWith(RECORD_FIELD_PREFIX);

/** The value that asks whether a field holds anything: `values.photo:*`, `values.photo:!*`. */
export const ANY_VALUE = '*';

/** What a list may ask of each kind, in the order a screen offers it. */
export function operatorsFor(type: string): readonly FilterOperator[] {
  if (itemKind(type) === 'boolean') return [':'];
  return indexedAs(type) === 'text' ? [':', ':!'] : [':', ':>=', ':<='];
}
