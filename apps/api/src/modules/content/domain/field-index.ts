/**
 * Content · domain/field-index.ts
 * What the value and reference indexes keep of a field.
 *
 * Both databases must find the same records, and they compare text differently.
 * So text is folded here, to lower case without accents, and a value that may
 * exist only once is compared by a digest of it exactly as it was typed.
 * Layer: domain (pure).
 */

import { createHash } from 'node:crypto';

import {
  CONTENT_KINDS,
  canBeUnique,
  canFilterBy,
  indexedAs,
  isListKind,
  itemKind,
  type ContentKind,
} from '@deservefirst/contracts';

/** Raise it when what is kept changes, and every index is built again. */
const LAYOUT = 1;
/** What the column holds. */
const LINE = 255;

/** One field as the index sees it, whoever's record it is on. */
export interface IndexedField {
  /** A post field's own id, or `entryFieldKey(type, key)`. */
  readonly fieldKey: string;
  /** Where the record keeps its value: a definition's id, or a key in an entry. */
  readonly source: string;
  /** How a list asks for it: `values.rating`, `fields.custom.rating`. */
  readonly token: string;
  readonly name: string;
  readonly type: string;
  readonly filterable: boolean;
  readonly uniqueValues: boolean;
}

export interface IndexedValue {
  readonly position: number;
  readonly text: string | null;
  readonly number: string | null;
  readonly date: Date | null;
  readonly unique: string | null;
}

export type ReferenceTarget = ContentKind | 'file';

export interface IndexedReference {
  readonly position: number;
  readonly targetKind: ReferenceTarget;
  readonly targetId: string;
}

const TARGETS: Readonly<Record<string, ReferenceTarget>> = {
  file_reference: 'file',
  metaobject_reference: 'entry',
  page_reference: 'page',
  article_reference: 'article',
  blog_reference: 'blog',
};
const isTarget = (kind: unknown): kind is ReferenceTarget =>
  kind === 'file' || (CONTENT_KINDS as readonly unknown[]).includes(kind);

/** Marks that sit on a letter, once it has been taken apart from them. */
const MARKS = /\p{M}+/gu;

/** A quote closes a value in an address, so none can be asked for: it counts as a space. */
export const foldText = (text: string): string =>
  [...text.normalize('NFD').replace(MARKS, '').toLowerCase().replace(/[\s"]+/g, ' ').trim()].slice(0, LINE).join('');

/** Capitals and accents count here: `SKU-1` and `sku-1` are two values. */
export const uniqueDigest = (text: string): string =>
  createHash('sha256').update(text.normalize('NFC').trim()).digest('hex');

const parsed = (value: unknown): unknown => {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
};

/** The single values in a field, from its stored text or its parsed form. */
function itemsOf(type: string, value: unknown): readonly unknown[] {
  if (value === null || value === undefined || value === '') return [];
  if (!isListKind(type)) return [itemKind(type) === 'rating' || itemKind(type) === 'mixed_reference' ? parsed(value) : value];
  const list = parsed(value);
  return Array.isArray(list) ? list : [];
}

const part = (item: unknown, name: string): unknown =>
  item && typeof item === 'object' ? (item as Record<string, unknown>)[name] : item;

const NUMBER = /^-?\d{1,20}(\.\d{1,20})?$/;

/** One value as the index compares it. Null for what has no place there. */
export function comparable(type: string, item: unknown): string | Date | null {
  const kind = itemKind(type);
  if (kind === 'rating') item = part(item, 'value');
  if (kind === 'mixed_reference') item = part(item, 'id');
  if (item === null || item === undefined || typeof item === 'object') return null;
  const text = String(item).trim();
  if (text === '') return null;
  switch (indexedAs(type)) {
    case 'number':
      return NUMBER.test(text) ? text : null;
    case 'date': {
      const at = new Date(text);
      return Number.isNaN(at.getTime()) ? null : at;
    }
    case 'text':
      // An id is compared as it is.
      return kind.endsWith('_reference') ? text.slice(0, LINE) : foldText(text) || null;
    default:
      return null;
  }
}

const EMPTY: IndexedValue = { position: 0, text: null, number: null, date: null, unique: null };

/**
 * The rows for one field of one record.
 *
 * An empty field a list can use has a row too, with nothing in it, so records
 * without a value can be found, and listed after the ones that have one.
 */
export function valuesOf(field: IndexedField, value: unknown): readonly IndexedValue[] {
  const filterable = field.filterable && canFilterBy(field.type);
  const unique = field.uniqueValues && canBeUnique(field.type);
  if (!filterable && !unique) return [];

  const kept = new Map<string, IndexedValue>();
  for (const item of itemsOf(field.type, value)) {
    const compared = comparable(field.type, item);
    if (compared === null) continue;
    const key = compared instanceof Date ? compared.toISOString() : compared;
    if (kept.has(key)) continue;
    const as = indexedAs(field.type);
    kept.set(key, {
      position: kept.size,
      text: as === 'text' ? (compared as string) : null,
      number: as === 'number' ? (compared as string) : null,
      date: as === 'date' ? (compared as Date) : null,
      // `007` and `7` are one number.
      unique: unique ? uniqueDigest(field.type === 'integer' ? String(Number(item)) : String(item)) : null,
    });
  }
  if (kept.size > 0) return [...kept.values()];
  return filterable ? [EMPTY] : [];
}

export function referencesOf(field: Pick<IndexedField, 'type'>, value: unknown): readonly IndexedReference[] {
  const kind = itemKind(field.type);
  const only = Object.hasOwn(TARGETS, kind) ? TARGETS[kind]! : null;
  if (only === null && kind !== 'mixed_reference') return [];

  const kept = new Map<string, IndexedReference>();
  for (const item of itemsOf(field.type, value)) {
    const targetKind = only ?? part(item, 'kind');
    const targetId = part(item, 'id');
    if (!isTarget(targetKind) || typeof targetId !== 'string' || targetId === '') continue;
    const key = `${targetKind} ${targetId}`;
    if (!kept.has(key)) kept.set(key, { position: kept.size, targetKind, targetId });
  }
  return [...kept.values()];
}

/** What the index of these fields holds, in one line: when it differs, it is built again. */
export function planOf(fields: readonly IndexedField[], namedBy: string | null = null): string {
  const facts = fields
    .map((field) => [field.fieldKey, field.type, field.filterable, field.uniqueValues])
    .sort(([one], [other]) => (String(one) < String(other) ? -1 : 1));
  return createHash('sha256').update(JSON.stringify([LAYOUT, namedBy, facts])).digest('hex');
}
