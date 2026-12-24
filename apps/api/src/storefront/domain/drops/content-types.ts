/**
 * Storefront · domain/drops/content-types.ts
 * Content types and their entries, by name and in a loop.
 *
 *   metaobjects.recipe['apple-pie'].cooking_time.value
 *   {% for recipe in metaobjects.recipe.values %}
 *   {% paginate metaobjects.recipe.values by 24 %}
 *
 * An entry's handle never holds an underscore, so `values_count` and
 * `content_type` cannot be the name of one. An entry called `values` can only
 * be reached in the loop.
 * Layer: domain (pure).
 */

import { contentTypePath, publishesPages, type EntryOrder } from '@deservefirst/contracts';

import { FOLLOWED_REFERENCES, noteCut } from '../followed-references';
import { handleNamed } from '../handles';
import { asSent } from '../redirects';
import { answersByName, LARGEST_PAGE, readByPage, type ReadPage } from '../paged-lists';
import type { ContentTypeRow, PublicEntry } from '../content-types';
import { entryDrops, entryPageDrop } from './custom-fields';
import { defineDrop, dropList, type DropContext } from './define';
import { createLookupBudget, type LookupBudget } from './lookup';

/** Entries a loop gives without `paginate`. */
export const ENTRIES_WITHOUT_PAGING = FOLLOWED_REFERENCES.unpaged;

type EntriesOfType = (typeId: string, order: EntryOrder, limit: number, offset: number) =>
  Promise<{ readonly entries: readonly PublicEntry[]; readonly total: number }>;

const pageOf = (type: ContentTypeRow, context: DropContext): ReadPage => async ({ limit, offset }) => {
  const load = context.load.entriesOfType as EntriesOfType | undefined;
  const found = await load?.(type.id, type.settings.order, Math.min(limit, LARGEST_PAGE), offset);
  return { items: entryDrops(found?.entries ?? [], context), total: found?.total ?? 0 };
};

const countOf = (type: ContentTypeRow, context: DropContext) =>
  (context.load.entryCount as ((typeId: string) => Promise<number>) | undefined)?.(type.id) ?? 0;

/**
 * The first entries, and a word to the merchant when a theme reads to the end
 * of them while there are more. One that asks for three is not told anything.
 */
async function firstEntries(type: ContentTypeRow, context: DropContext): Promise<readonly unknown[]> {
  const { items, total } = await pageOf(type, context)({ limit: ENTRIES_WITHOUT_PAGING, offset: 0 });
  if (total <= items.length || items.length === 0) return items;
  const ended = () => noteCut(context.load, 'unpaged');
  return new Proxy([...items], {
    get(list, key) {
      if (key === Symbol.iterator || key === String(items.length - 1)) ended();
      if (key !== 'slice') return Reflect.get(list, key);
      return (from?: number, to?: number) => {
        if (to === undefined || to >= items.length) ended();
        return list.slice(from, to);
      };
    },
  });
}

export const contentTypeFieldDrop = defineDrop<ContentTypeRow['fields'][number]>('content_type_field', {
  key: (field) => field.key,
  name: (field) => field.name,
  /** The word a theme meets as the type of an entry's own field. */
  type: (field) =>
    field.type
      .replace(/^(list\.)?((?:single_line|multi_line|rich)_text)$/, '$1$2_field')
      .replace(/^(list\.)?(integer|decimal)$/, '$1number_$2'),
});

/** Ours: what a theme needs to show entries of a type it was not written for. */
const typeDrop = defineDrop<ContentTypeRow>('content_type', {
  type: (type) => type.type,
  name: (type) => type.name,
  /** What its list is headed with. */
  title: (type) => type.settings.listTitle ?? type.name,
  /** Its list page, or null when it has none. */
  url: (type, context) =>
    publishesPages(type.settings) ? `${context.rootPath ?? ''}${asSent(contentTypePath(type.settings.address))}` : null,
  fields: (type, context) => dropList(contentTypeFieldDrop, type.fields, context),
  /** The key of the file field that pictures an entry in lists, or null. */
  thumbnail_key: (type) => type.settings.thumbnailKey,
  entries: firstEntries,
  entries_count: countOf,
});

export const contentTypeDrop = (type: ContentTypeRow, context: DropContext): Record<string, unknown> =>
  readByPage(typeDrop(type, context), { entries: pageOf(type, context) });

/** Names the engine and the language probe for, which are never a merchant's. */
const PROBED: ReadonlySet<string> = new Set([
  'then', 'catch', 'finally', 'next', 'toLiquid', 'valueOf', 'toString', 'toJSON',
  'constructor', 'prototype', '__proto__', 'size', 'first', 'last',
]);

/** Answers a name once, however often it is asked. Nothing is listed or written. */
function lookup(answer: (name: string) => unknown): Readonly<Record<string, unknown>> {
  const given = new Map<string, unknown>();
  const resolve = (key: string | symbol): unknown => {
    if (typeof key !== 'string' || PROBED.has(key)) return undefined;
    if (!given.has(key)) given.set(key, answer(key));
    return given.get(key);
  };
  return answersByName(
    new Proxy({} as Record<string, unknown>, {
      get: (_target, key) => resolve(key),
      has: (_target, key) => resolve(key) !== undefined,
      ownKeys: () => [],
      getOwnPropertyDescriptor(_target, key) {
        const value = resolve(key);
        return value === undefined ? undefined : { configurable: true, enumerable: false, writable: false, value };
      },
      set: () => false,
    }),
  );
}

/** One type: its entries by handle, in a loop, and how many there are. */
function entriesByHandle(type: ContentTypeRow, budget: LookupBudget, context: DropContext) {
  const named = context.load.entryNamed as ((typeId: string, handle: string, type: string) => Promise<PublicEntry | null>) | undefined;
  const found = lookup((name) => {
    if (name === 'values') return firstEntries(type, context);
    if (name === 'values_count') return countOf(type, context);
    if (name === 'content_type') return contentTypeDrop(type, context);
    const handle = handleNamed(name);
    if (handle === '') return null;
    if (!budget.spend(`entry:${type.type}/${handle}`)) {
      noteCut(context.load, 'named');
      return null;
    }
    return (named?.(type.id, handle, type.type) ?? Promise.resolve(null)).then((entry) => (entry ? entryPageDrop(entry, context) : null));
  });
  return readByPage(found, { values: pageOf(type, context) });
}

/**
 * `metaobjects`: every type a visitor may see, by its key.
 *
 * Types have an allowance of their own, so that naming a few leaves the lookups
 * a page has for entries, posts and products alone.
 */
export function metaobjectsDrop(budget: LookupBudget, context: DropContext): Readonly<Record<string, unknown>> {
  const named = context.load.contentTypeNamed as ((type: string) => Promise<ContentTypeRow | null>) | undefined;
  const types = createLookupBudget();
  return lookup((name) => {
    if (!/^[a-z0-9_-]{1,64}$/i.test(name)) return null;
    if (!types.spend(name)) {
      noteCut(context.load, 'named');
      return null;
    }
    return (named?.(name) ?? Promise.resolve(null)).then((type) => (type ? entriesByHandle(type, budget, context) : null));
  });
}
