/**
 * Storefront · domain/content-types.ts
 * Content types and entries as their pages and themes are given them.
 * Layer: domain (pure).
 */

import type { ContentTypeSettings, EntryOrder } from '@deservefirst/contracts';

import type { EntryRow } from './drops/custom-fields';
import type { RouteMatch } from './routing';

/** A type as themes and addresses need it. */
export interface ContentTypeRow {
  readonly id: string;
  /** Its key, which names its templates. */
  readonly type: string;
  readonly name: string;
  readonly description: string | null;
  readonly settings: ContentTypeSettings;
  /** Its fields in order, with the names a person reads. */
  readonly fields: readonly { readonly key: string; readonly name: string; readonly type: string }[];
  readonly updatedAt: Date | null;
}

/** An entry with what its own page needs beside its fields. */
export interface PublicEntry extends EntryRow {
  readonly typeId: string;
  readonly templateSuffix: string | null;
  readonly publishedAt: Date | null;
  readonly updatedAt: Date | null;
}

export interface EntrySlice {
  readonly order: EntryOrder;
  readonly limit: number;
  readonly offset: number;
}

/** Entries on one page of a list, where the theme does not choose. */
export const ENTRIES_PER_PAGE = 12;

/** What a list is headed with. */
export const listTitleOf = (type: ContentTypeRow): string => type.settings.listTitle ?? type.name;

/** What `placed` asks a store. */
export interface TypesHere {
  contentTypeAt?(address: string): Promise<ContentTypeRow | null>;
  pageByHandle(handle: string): Promise<object | null>;
}

/**
 * The route, once the store has said what is there.
 *
 * `/pages/recipes` is spelled the same whether it is a page or the list of a
 * content type. The two are kept from sharing an address when either is saved;
 * were they to share one all the same, the page is what people linked to first.
 */
export async function placed(match: RouteMatch, store: TypesHere): Promise<RouteMatch> {
  if (match.pageType !== 'page' || match.parentHandle || !match.handle) return match;
  const type = await store.contentTypeAt?.(match.handle);
  return type && !(await store.pageByHandle(match.handle)) ? { ...match, pageType: 'metaobject-list' } : match;
}
