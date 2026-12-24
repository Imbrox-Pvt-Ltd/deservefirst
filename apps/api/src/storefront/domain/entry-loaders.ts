/**
 * Storefront · domain/entry-loaders.ts
 * What a render may read of content types, entries and what fields point at.
 *
 * One place, because one allowance covers all of it: an entry met in a loop, by
 * its handle and through a field is one record, counted once.
 * Layer: domain (pure).
 */

import type { EntryOrder, ReferenceLimit } from '@deservefirst/contracts';

import type { ContentTypeRow, EntrySlice, PublicEntry } from './content-types';
import type { ArticleRow, BlogRow, PageRow } from './drops/content';
import type { EntryRow, LibraryFileRow } from './drops/custom-fields';
import { followReferences, referenceBudget, type FollowedReferences, type ReferenceBudget } from './followed-references';

type ByIds<Row> = (ids: readonly string[]) => Promise<readonly Row[]>;

/** The part of the store's reader this needs. A source without one has none of them. */
export interface EntryReader {
  contentTypeNamed?(type: string): Promise<ContentTypeRow | null>;
  entryAt?(typeId: string, handle: string): Promise<PublicEntry | null>;
  entriesOf?(typeId: string, slice: EntrySlice): Promise<{ readonly entries: readonly PublicEntry[]; readonly total: number }>;
  publishedEntries?: ByIds<EntryRow>;
  libraryFiles?: ByIds<LibraryFileRow>;
  referencedPages?: ByIds<PageRow>;
  referencedArticles?: ByIds<ArticleRow>;
  referencedBlogs?: ByIds<BlogRow>;
  /** The ids of records by what a setting calls them. Whether they may be shown is asked when they are read. */
  idsNamed?(kind: NamedKind, names: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** What a setting can name: `about`, `news`, `news/first-post` and, for an entry, `recipe/apple-pie`. */
export type NamedKind = 'page' | 'blog' | 'article' | 'entry';

/** The kinds of record a field may point at, and the loader that follows each. */
export const FOLLOWED_LOADERS = {
  entry: 'publishedEntries',
  file: 'libraryFiles',
  page: 'referencedPages',
  article: 'referencedArticles',
  blog: 'referencedBlogs',
} as const;
export type FollowedKind = keyof typeof FOLLOWED_LOADERS;

export function entryLoaders(
  data: EntryReader,
  budget: ReferenceBudget = referenceBudget(),
): Record<string, (...args: never[]) => unknown> {
  const follow = <Row extends { readonly id: string }>(load: ByIds<Row> | undefined) =>
    followReferences<Row>(async (ids) => (await load?.(ids)) ?? [], budget);

  const entries = follow<EntryRow>(data.publishedEntries && ((ids) => data.publishedEntries!(ids)));
  const followed: Record<FollowedKind, FollowedReferences<never>> = {
    entry: entries as never,
    file: follow<LibraryFileRow>(data.libraryFiles && ((ids) => data.libraryFiles!(ids))) as never,
    page: follow<PageRow>(data.referencedPages && ((ids) => data.referencedPages!(ids))) as never,
    article: follow<ArticleRow>(data.referencedArticles && ((ids) => data.referencedArticles!(ids))) as never,
    blog: follow<BlogRow>(data.referencedBlogs && ((ids) => data.referencedBlogs!(ids))) as never,
  };
  const totals = new Map<string, Promise<number>>();

  // The arguments are words and numbers: a render remembers an answer by them.
  return {
    ...(Object.fromEntries(
      Object.entries(FOLLOWED_LOADERS).map(([kind, name]) => [name, followed[kind as FollowedKind]]),
    ) as unknown as Record<string, (...args: never[]) => unknown>),
    readAhead: ((kind: FollowedKind, ids: readonly string[]) => followed[kind].ahead(ids)) as never,
    referencesCut: ((limit: ReferenceLimit) => { budget.cut.add(limit); }) as never,
    referenceBudget: (() => budget) as never,
    contentTypeNamed: (async (type: string) => (await data.contentTypeNamed?.(type)) ?? null) as never,
    entryNamed: (async (typeId: string, handle: string, type: string) => {
      const entry = await data.entryAt?.(typeId, handle);
      if (entry) return entries.holding([entry])[0] ?? null;
      // Renamed since the theme was written. A draft that has the handle today is not shown by it.
      const id = (await data.idsNamed?.('entry', [`${type}/${handle}`]))?.values().next().value;
      return id === undefined ? null : ((await entries([id]))[0] ?? null);
    }) as never,
    entriesOfType: (async (typeId: string, order: EntryOrder, limit: number, offset: number) => {
      const found = data.entriesOf?.(typeId, { order, limit, offset });
      if (!found) return { entries: [], total: 0 };
      totals.set(typeId, found.then(({ total }) => total));
      const { entries: rows, total } = await found;
      return { entries: entries.holding(rows), total };
    }) as never,
    entryCount: ((typeId: string) =>
      totals.get(typeId) ??
      Promise.resolve(data.entriesOf?.(typeId, { order: 'newest', limit: 1, offset: 0 })).then((found) => found?.total ?? 0)) as never,
  };
}
