/**
 * Storefront · infrastructure/sql-content-types.ts
 * Content types and their entries as a visitor may read them.
 *
 * Every read here asks for the same things: this store, a type that exists and
 * is open to themes, an entry that is published and whose date has come. A page
 * for a type or an entry also needs the type to have pages, which is the
 * address's question and is asked by `typeAt`.
 * Layer: infrastructure.
 */

import {
  isEntryOrder,
  NEW_CONTENT_TYPE,
  publishesPages,
} from '@deservefirst/contracts';

import { and, as, col, compare, contains, escapeLikeTerm, isNull, or, type Condition, type Query } from '../../core/query';
import type { ContentTypeRow, EntrySlice, PublicEntry } from '../domain';
import { ENTRY_COLUMNS, LIVE_ENTRY, onUnlessOff, PAGES_OF_TYPE, toEntry, TYPE_OF_ENTRY } from './sql-custom-data';

interface Row extends Record<string, unknown> {}

const textOf = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const dateOf = (value: unknown): Date | null => (value ? new Date(value as string | Date) : null);

const fieldsIn = (stored: unknown): ContentTypeRow['fields'] => {
  const fields: unknown = typeof stored === 'string' ? JSON.parse(stored) : stored;
  return (Array.isArray(fields) ? fields : []).map(({ key, name, type }) => ({ key: String(key), name: String(name), type: String(type) }));
};

const toType = (row: Row): ContentTypeRow => ({
  id: String(row.id),
  type: String(row.type),
  name: String(row.name),
  description: textOf(row.description),
  settings: {
    hasPages: Boolean(row.has_pages),
    address: textOf(row.address),
    listTitle: textOf(row.list_title),
    order: isEntryOrder(row.entry_order) ? row.entry_order : NEW_CONTENT_TYPE.order,
    listTemplateSuffix: textOf(row.list_template_suffix),
    seoTitleKey: textOf(row.seo_title_key),
    seoDescriptionKey: textOf(row.seo_description_key),
    thumbnailKey: textOf(row.thumbnail_key),
    onStorefront: onUnlessOff(row.on_storefront),
    translatable: onUnlessOff(row.translatable),
  },
  fields: fieldsIn(row.fields),
  updatedAt: dateOf(row.updated_at),
});

async function typeWhere(query: Query, storeId: string, column: 'address' | 'type', value: string) {
  const row = await query
    .table<Row>('metaobject_definitions', { scope: 'none' })
    .where('store_id', storeId)
    .where(column, value)
    .whereNull('deleted_at')
    .first();
  const type = row && toType(row);
  return type?.settings.onStorefront ? type : null;
}

/** The type whose pages are at `/pages/{address}`. One without pages is not found there. */
export async function typeAt(query: Query, storeId: string, address: string): Promise<ContentTypeRow | null> {
  const type = await typeWhere(query, storeId, 'address', address);
  return type && publishesPages(type.settings) ? type : null;
}

/** The type a theme names by its key, with pages or without. */
export const typeNamed = (query: Query, storeId: string, type: string): Promise<ContentTypeRow | null> =>
  typeWhere(query, storeId, 'type', type);

const entriesWithType = (query: Query) =>
  query
    .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
    .select(
      ...ENTRY_COLUMNS(),
      as(col('e.definition_id'), 'definition_id'),
      as(col('e.template_suffix'), 'template_suffix'),
      as(col('e.published_at'), 'published_at'),
      as(col('e.updated_at'), 'updated_at'),
    )
    .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd');

const liveEntries = (query: Query, storeId: string, typeId: string) =>
  entriesWithType(query)
    .where('e.store_id', storeId)
    .where('e.definition_id', typeId)
    .whereCondition(LIVE_ENTRY());

const toPublicEntry = (row: Row): PublicEntry => ({
  ...toEntry(row),
  typeId: String(row.definition_id),
  templateSuffix: textOf(row.template_suffix),
  publishedAt: dateOf(row.published_at),
  updatedAt: dateOf(row.updated_at),
});

export async function entryAt(query: Query, storeId: string, typeId: string, handle: string): Promise<PublicEntry | null> {
  const row = await liveEntries(query, storeId, typeId).where('e.handle', handle).first();
  return row ? toPublicEntry(row) : null;
}

/** The entry somebody reading in one of these languages would call that. */
export async function entryTranslatedAs(
  query: Query,
  storeId: string,
  typeId: string,
  handle: string,
  locales: readonly string[],
): Promise<PublicEntry | null> {
  if (locales.length === 0) return null;
  const row = await liveEntries(query, storeId, typeId)
    .join(
      'metaobject_entries_translations',
      and(
        compare(col('t.store_id'), '=', col('e.store_id')),
        compare(col('t.owner_id'), '=', col('e.id')),
        compare(col('t.field'), '=', 'handle'),
        compare(col('t.status'), '=', 'published'),
        compare(col('t.value'), '=', handle),
      ),
      't',
    )
    .whereIn('t.locale', [...locales])
    // Null is from before the switch, when everything was on.
    .whereCondition(or(isNull(col('d.translatable')), compare(col('d.translatable'), '=', true)))
    .first();
  return row ? toPublicEntry(row) : null;
}

/** One entry as it was last saved, whoever may see it. For a signed preview only. */
export async function savedEntry(query: Query, storeId: string, id: string): Promise<PublicEntry | null> {
  const row = await entriesWithType(query).where('e.store_id', storeId).where('e.id', id).whereNull('e.deleted_at').first();
  return row ? toPublicEntry(row) : null;
}

/** Entries with a page of their own that say this, by name first. */
export async function entriesSaying(
  query: Query,
  storeId: string,
  terms: string,
  limit: number,
): Promise<readonly PublicEntry[]> {
  const matching = (condition: Condition) =>
    entriesWithType(query)
      .where('e.store_id', storeId)
      .whereCondition(LIVE_ENTRY())
      .whereCondition(PAGES_OF_TYPE('d'))
      .whereCondition(condition)
      .orderBy('e.display_name', 'ASC')
      .orderBy('e.id', 'ASC')
      .limit(limit)
      .get();
  const term = escapeLikeTerm(terms);
  const named = await matching(or(contains('e.display_name', term), contains('e.handle', term)));
  if (named.length >= limit) return named.map(toPublicEntry);
  // The words kept beside an entry are plain text, so what matches there is read there.
  const known = new Set(named.map(({ id }) => String(id)));
  const said = (await matching(contains('e.search_text', term))).filter(({ id }) => !known.has(String(id)));
  return [...named, ...said].slice(0, limit).map(toPublicEntry);
}

export async function entriesOf(
  query: Query,
  storeId: string,
  typeId: string,
  { order, limit, offset }: EntrySlice,
): Promise<{ readonly entries: readonly PublicEntry[]; readonly total: number }> {
  const [column, direction] =
    order === 'name' ? (['e.display_name', 'ASC'] as const) : (['e.published_at', order === 'oldest' ? 'ASC' : 'DESC'] as const);
  const [rows, total] = await Promise.all([
    liveEntries(query, storeId, typeId)
      .orderBy(column, direction)
      .orderBy('e.id', direction)
      .limit(limit)
      .offset(offset)
      .get(),
    liveEntries(query, storeId, typeId).count(),
  ]);
  return { entries: rows.map(toPublicEntry), total };
}
