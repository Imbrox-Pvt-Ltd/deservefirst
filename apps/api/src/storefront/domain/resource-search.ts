/**
 * Storefront · domain/resource-search.ts
 * What a theme setting is allowed to point at, and how it is searched.
 *
 * A section setting of type `product` holds a handle. Until now the editor drew
 * that as a text field and a merchant typed the handle from memory — which
 * works exactly as well as remembering a URL slug for a product you named six
 * months ago. This is what a picker searches.
 *
 * The searchable types are an ALLOW-LIST rather than a mapping the caller
 * supplies, and that is the security-relevant part. The type arrives in a query
 * string, and a value that reached a table name would be a way to read any
 * table in the database through a settings panel. Anything not named here is
 * refused before a query is built.
 * Layer: domain (pure).
 */

/** A setting type that refers to a record. */
export type SearchableType = 'product' | 'collection' | 'page' | 'blog' | 'article' | 'link_list';

export interface ResourceMatch {
  /** What it is called now, when the setting still names it by an older handle. */
  readonly now?: string;
  readonly handle: string;
  readonly title: string;
  /** Context that distinguishes two similar titles — a status, a parent blog. */
  readonly subtitle: string | null;
  /**
   * Whether customers can currently see it.
   *
   * Shown rather than filtered. A merchant setting up a homepage before launch
   * is referring to drafts on purpose, and hiding them would make the picker
   * useless at exactly the moment it is most used — but a section pointing at
   * something invisible renders empty, so they need to know.
   */
  readonly published: boolean;
}

export const SEARCHABLE_TYPES: readonly SearchableType[] = [
  'product',
  'collection',
  'page',
  'blog',
  'article',
  'link_list',
];

export function isSearchableType(value: unknown): value is SearchableType {
  return typeof value === 'string' && (SEARCHABLE_TYPES as readonly string[]).includes(value);
}

/**
 * How many matches one search returns.
 *
 * Small on purpose. A picker is for finding one thing, and a list long enough
 * to scroll is one a merchant searches again rather than reads — so the effort
 * belongs in matching well, not in returning more.
 */
export const SEARCH_LIMIT = 20;

/**
 * How many handles one resolve call may name.
 *
 * A list setting holds a handful — a featured-products row is six, not six
 * hundred. The bound is here so a crafted request cannot turn one lookup into
 * a scan of the whole table by naming every handle in it.
 */
export const RESOLVE_LIMIT = 100;

/**
 * The handles to resolve, from whatever arrived in the query string.
 *
 * Order is preserved and duplicates dropped: a list setting's order is the
 * order it renders in, so the caller gets its own sequence back rather than
 * whatever the database felt like returning.
 */
export function parseHandles(input: unknown): readonly string[] {
  const raw = String(input ?? '')
    .split(',')
    .map((handle) => handle.trim())
    .filter((handle) => handle !== '');

  return [...new Set(raw)].slice(0, RESOLVE_LIMIT);
}

/**
 * Cleans a merchant's typing into something to match on.
 *
 * The wildcards are added by the query, not here: a term containing `%` must
 * match a literal per cent sign rather than everything, and the only way to
 * guarantee that is to escape it before it is ever concatenated.
 */
export function normaliseSearchTerm(input: unknown): string {
  return String(input ?? '')
    .trim()
    .slice(0, 100)
    // `_` matches any single character in SQL LIKE and appears in real handles.
    .replace(/[%_\\]/g, (character) => `\\${character}`);
}

/** What a store defines for itself: the types it made, their entries and fields. */
export const CONTENT_PICK_TYPES = ['content_type', 'content_field', 'entry'] as const;
export type ContentPickType = (typeof CONTENT_PICK_TYPES)[number];

export const isContentPickType = (value: unknown): value is ContentPickType =>
  (CONTENT_PICK_TYPES as readonly unknown[]).includes(value);

/** Which of them a setting can take. */
export interface ContentPick {
  /** The content type to look in. Null offers the entries of all of them. */
  readonly of: string | null;
  /** `article`, `page` or `blog`: the custom fields of that kind of record instead. */
  readonly record: string | null;
  /** Only fields that this kind of setting can show. */
  readonly fits: string | null;
  /** Only fields of these kinds. */
  readonly kinds: readonly string[];
  /** Only fields whose entries are of this content type. */
  readonly entryType: string | null;
}

export function contentPickFrom(query: URLSearchParams): ContentPick {
  const said = (name: string): string | null => query.get(name)?.trim() || null;
  return {
    of: said('of'),
    record: said('record'),
    fits: said('fits'),
    kinds: (said('kinds') ?? '').split(',').filter((kind) => kind !== ''),
    entryType: said('entryType'),
  };
}
