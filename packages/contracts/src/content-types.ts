/**
 * Contracts · content-types.ts
 * What a content type may switch on, and where its entries live on a storefront.
 *
 * Shared because the API refuses by these rules, the admin shows them before it
 * asks, and the storefront routes by the same addresses.
 * Layer: contracts (pure).
 */

import { handleFrom } from './handles';

export const CONTENT_TYPE_LIMITS = {
  /** Types in one store. */
  types: 128,
  /** Fields in one type. */
  fields: 40,
  /** The part of an address that names a type. */
  address: 100,
  /** Entries a bulk action takes at once. */
  bulk: 250,
} as const;

/** How a type's own page lists its entries. */
export const ENTRY_ORDERS = ['newest', 'oldest', 'name'] as const;
export type EntryOrder = (typeof ENTRY_ORDERS)[number];

export const isEntryOrder = (value: unknown): value is EntryOrder =>
  (ENTRY_ORDERS as readonly unknown[]).includes(value);

/** Everything about a type that is not a field. */
export interface ContentTypeSettings {
  /** Whether each published entry has a page, and the type a page listing them. */
  readonly hasPages: boolean;
  /**
   * The `recipes` of `/pages/recipes/apple-pie`. Kept while pages are off, so
   * turning them on again brings back the addresses people linked to.
   */
  readonly address: string | null;
  /** What the listing is headed with. Null means the type's own name. */
  readonly listTitle: string | null;
  readonly order: EntryOrder;
  /** The theme template the listing asks for, beyond the type's own. */
  readonly listTemplateSuffix: string | null;
  /** The fields an entry's search listing is taken from when it has none of its own. */
  readonly seoTitleKey: string | null;
  readonly seoDescriptionKey: string | null;
  /** The file field that pictures an entry in lists. */
  readonly thumbnailKey: string | null;
  /** Whether themes may read the entries at all, which means visitors may. */
  readonly onStorefront: boolean;
  readonly translatable: boolean;
}

export const NEW_CONTENT_TYPE: ContentTypeSettings = {
  hasPages: false,
  address: null,
  listTitle: null,
  order: 'newest',
  listTemplateSuffix: null,
  seoTitleKey: null,
  seoDescriptionKey: null,
  thumbnailKey: null,
  onStorefront: true,
  translatable: true,
};

/** The first part of every address a type and its entries have. */
const PAGES = '/pages';

export const contentTypePath = (address: string): string => `${PAGES}/${address}`;
export const entryPath = (address: string, entryHandle: string): string =>
  `${contentTypePath(address)}/${entryHandle}`;

/** Whether readers can open the type's pages. An address alone is not enough. */
export const publishesPages = (
  type: Pick<ContentTypeSettings, 'hasPages' | 'address' | 'onStorefront'>,
): type is typeof type & { readonly address: string } =>
  type.hasPages && type.onStorefront && type.address !== null && type.address !== '';

/** The address a type's name makes, and the only way one may be spelled. */
// slow-pattern: handleFrom gives back at most CONTENT_TYPE_LIMITS.address characters.
export const typeAddressFrom = (name: string): string => handleFrom(name, CONTENT_TYPE_LIMITS.address).replace(/-+$/, '');

export const isContentTypeAddress = (value: string): boolean => value !== '' && typeAddressFrom(value) === value;

/** What a record that can be named by a field, a menu or an index is called. */
export const CONTENT_KINDS = ['entry', 'article', 'page', 'blog'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/**
 * One field in the value and reference indexes.
 *
 * A post's field has an id of its own. An entry's is a key inside its type, so
 * the type goes in front of it.
 */
export const entryFieldKey = (contentTypeId: string, key: string): string => `${contentTypeId}.${key}`;

/**
 * What one of an entry's fields is translated under. Not its bare key: a type
 * may have a field called `handle`, and `handle` is the entry's address.
 */
export const entryTranslationKey = (key: string): string => `values.${key}`;

/** What the name of a content type's field is translated under, beside the type's own `name`. */
export const fieldNameTranslationKey = (key: string): string => `fields.${key}`;

/** The kinds of field that hold words. A number or a date is the same in every language. */
const TRANSLATED_KINDS: readonly string[] = ['single_line_text', 'multi_line_text', 'rich_text', 'list.single_line_text'];
export const isTranslatedKind = (type: string): boolean => TRANSLATED_KINDS.includes(type);

/** A list is translated as a whole, one item a line: another language may need more items, or fewer. */
export const translationSource = (value: unknown): string =>
  Array.isArray(value) ? value.join('\n') : typeof value === 'string' ? value : '';
export const translatedValue = (type: string, text: string): string | readonly string[] =>
  type.startsWith('list.') ? text.split('\n').map((item) => item.trim()).filter((item) => item !== '') : text;

export type ContentImportState =
  | 'preview' | 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'undoing' | 'undone';
