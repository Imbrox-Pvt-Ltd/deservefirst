/**
 * Contracts · custom-fields.ts
 * What a merchant's own field may be: where it attaches, what it holds, limits.
 *
 * Shared because three sides must agree: the API that refuses, the form that
 * offers, and the theme reader that prints. The type words are the ones content
 * types already use for their fields, plus a list of entries.
 * Layer: contracts (pure).
 */

import type { FieldRules } from './field-rules';

/** The records that can carry custom fields, as they are named in addresses. */
export const FIELD_OWNERS = ['article', 'page', 'blog', 'shop'] as const;
export type FieldOwner = (typeof FIELD_OWNERS)[number];
/** The owners there are many of. The shop is one record, so it has no list, no index and nothing to be unique among. */
export type ListedFieldOwner = Exclude<FieldOwner, 'shop'>;

export const isFieldOwner = (value: unknown): value is FieldOwner =>
  (FIELD_OWNERS as readonly unknown[]).includes(value);

/** Kinds that also come as a list, in the order a form offers them. */
const LISTED = [
  'single_line_text',
  'integer',
  'decimal',
  'date',
  'date_time',
  'url',
  'link',
  'color',
  'rating',
  'file_reference',
  'metaobject_reference',
  'page_reference',
  'article_reference',
  'blog_reference',
  'mixed_reference',
] as const;
type Listed = (typeof LISTED)[number];

export const CUSTOM_FIELD_TYPES = [
  'single_line_text',
  'multi_line_text',
  'rich_text',
  'integer',
  'decimal',
  'boolean',
  'date',
  'date_time',
  'url',
  'link',
  'color',
  'rating',
  'file_reference',
  'metaobject_reference',
  'page_reference',
  'article_reference',
  'blog_reference',
  'mixed_reference',
  ...LISTED.map((kind) => `list.${kind}` as const),
] as const;
export type CustomFieldType = Exclude<(typeof CUSTOM_FIELD_TYPES)[number], `list.${string}`> | `list.${Listed}`;

/** Both kinds of field that point at an entry, and so name one content type. */
export const holdsEntries = (type: string): boolean =>
  type === 'metaobject_reference' || type === 'list.metaobject_reference';

export const CUSTOM_FIELD_LIMITS = {
  /** Definitions for one kind of record. */
  definitions: 256,
  /** Shown on the form itself; the rest are behind "All fields". */
  pinned: 50,
  /** A namespace or a key. */
  identifier: 64,
  name: 255,
  description: 1_000,
  /** One value, as it is stored. */
  value: 65_536,
  url: 2_048,
  /** Values in one list. */
  list: 128,
} as const;

/** How much of what fields point at one public page may load. */
export const FOLLOWED_REFERENCES = {
  /** Different entries and files on one page, together. */
  perPage: 256,
  /** An entry, an entry it names, and so on. */
  depth: 4,
  /** Items of their lists a page may print, the same one counted each time. Lists inside lists multiply. */
  shown: 20_000,
  /** Entries a loop over a type is given where the theme does not paginate. */
  unpaged: 50,
  /** Entries a theme may name by their handles on one page, and as many types. */
  named: 20,
} as const;

/** The limit a page ran into, which the theme editor names. */
export type ReferenceLimit = keyof typeof FOLLOWED_REFERENCES;

export const DEFAULT_FIELD_NAMESPACE = 'custom';

/** Lowercase letters, digits and underscores, starting with a letter. */
export const FIELD_IDENTIFIER = /^[a-z][a-z0-9_]*$/;

/** `Reading time` becomes `reading_time`, so nobody has to invent a key. */
export function fieldKeyFrom(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    // One underscore at most, wherever there is one.
    .replace(/^[^a-z]+|_$/g, '')
    .slice(0, CUSTOM_FIELD_LIMITS.identifier)
    .replace(/_$/, '');
}

/** A definition as every screen and the API pass it. */
export interface CustomFieldDefinition {
  readonly id: string;
  readonly owner: FieldOwner;
  readonly namespace: string;
  readonly key: string;
  readonly name: string;
  readonly description: string | null;
  readonly type: CustomFieldType;
  /** The content type an entry field takes its entries from. */
  readonly contentTypeId: string | null;
  /** Rules beyond the kind. See `field-rules.ts`. */
  readonly rules: FieldRules;
  /** Its place among the fields of its kind of record; null comes after every number. */
  readonly position: number | null;
  /** Shown on the form itself, not only under "all fields". */
  readonly pinned: boolean;
  /** Lists can be narrowed by it. */
  readonly filterable: boolean;
  /** No two records may hold the same value. */
  readonly uniqueValues: boolean;
  /** Whether themes may read it, which means visitors may. */
  readonly onStorefront: boolean;
  readonly version: number;
}
