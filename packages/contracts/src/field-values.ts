/**
 * Contracts · field-values.ts
 * The shape of each kind of value, as it is stored, sent and read by a theme.
 *
 *   color                     "#rrggbb", lowercase
 *   rating                    { value, scale_min, scale_max }
 *   link                      { text, url }
 *   date_time                 ISO text in UTC, asked and shown in the store's own time
 *   page_, article_, blog_reference   the id
 *   mixed_reference           { kind, id }
 *   list.X                    an array of those
 * Layer: contracts (pure).
 */

import { isListKind, itemKind } from './field-index';

export interface RatingValue {
  readonly value: number;
  readonly scale_min: number;
  readonly scale_max: number;
}

export interface LinkValue {
  readonly text: string;
  readonly url: string;
}

/** What a field can point at. */
export const REFERENCE_KINDS = ['entry', 'page', 'article', 'blog', 'file'] as const;
export type ReferenceKind = (typeof REFERENCE_KINDS)[number];

export interface FieldReference {
  readonly kind: ReferenceKind;
  readonly id: string;
}

export const isReferenceKind = (value: unknown): value is ReferenceKind =>
  (REFERENCE_KINDS as readonly unknown[]).includes(value);

const POINTS_AT: Readonly<Record<string, ReferenceKind | 'mixed'>> = {
  metaobject_reference: 'entry',
  page_reference: 'page',
  article_reference: 'article',
  blog_reference: 'blog',
  file_reference: 'file',
  mixed_reference: 'mixed',
};

/** What a kind of field points at, a list as its items do. Null for one that holds a value of its own. */
export const pointsAt = (type: string): ReferenceKind | 'mixed' | null =>
  Object.hasOwn(POINTS_AT, itemKind(type)) ? POINTS_AT[itemKind(type)]! : null;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Everything a value points at, in order. Whatever is not a reference is left out. */
export function referencesIn(type: string, value: unknown): readonly FieldReference[] {
  const target = pointsAt(type);
  if (target === null || value === null || value === undefined) return [];
  const items: readonly unknown[] = isListKind(type) ? (Array.isArray(value) ? value : []) : [value];
  return items.flatMap((item): readonly FieldReference[] => {
    if (target !== 'mixed') return typeof item === 'string' && item !== '' ? [{ kind: target, id: item }] : [];
    return isRecord(item) && isReferenceKind(item.kind) && typeof item.id === 'string' && item.id !== ''
      ? [{ kind: item.kind, id: item.id }]
      : [];
  });
}
