/**
 * Storefront · infrastructure/sql-custom-data.ts
 * The entries and files that a store's own fields point at.
 *
 * Published entries of a content type that still exists, in this store, and
 * nothing else: an entry taken down after a post named it is simply not found.
 *
 * Text that a theme prints as it stands is cleaned here as well as when it is
 * saved, because entries were stored before anything could show them.
 * Layer: infrastructure.
 */

import { entryPath, sanitiseRichText } from '@deservefirst/contracts';

import { and, as, col, compare, isNotNull, isNull, now, or, type Condition, type Query } from '../../core/query';
import { canNameEntry, valueTypeOf, type MetaobjectFieldDefinition } from '../../modules/content/contracts';
import { safeUrl, type EntryRow, type PublicEntry, type LibraryFileRow, type MetafieldRow } from '../domain';

interface Row extends Record<string, unknown> {}

/** The public address of a stored file. */
export type FileUrl = (storeId: string, key: string, version: string | null) => string;

function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Null is from before the switch, when everything was on. */
export const onUnlessOff = (value: unknown): boolean => value === null || value === undefined || Boolean(value);

/** One value as a page may print it, whichever language it is in. */
export function shownValue(type: MetaobjectFieldDefinition['type'], value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (type === 'rich_text') return sanitiseRichText(String(value), 'staffContent').html;
  if (type === 'url') return safeUrl(String(value));
  return value;
}

export function toEntry(row: Row): Omit<PublicEntry, 'typeId'> {
  const values = (parsed(row.entry_values) ?? {}) as Readonly<Record<string, unknown>>;
  const definitions = (parsed(row.entry_fields) ?? []) as readonly MetaobjectFieldDefinition[];
  const type = String(row.type);
  const handle = String(row.handle ?? '');
  const naming = definitions.find(({ key, type: kind }) => key === row.display_name_key && canNameEntry(kind));
  const named = naming && values[naming.key];
  const typeAddress = row.has_pages && onUnlessOff(row.on_storefront) && row.address ? String(row.address) : null;
  const fields: Record<string, MetafieldRow> = {};
  for (const field of definitions) {
    fields[field.key] = {
      namespace: type,
      key: field.key,
      type: valueTypeOf(field.type),
      value: shownValue(field.type, values[field.key]),
    };
  }
  return {
    id: String(row.id),
    handle,
    type,
    name: typeof named === 'string' && named.trim() !== '' ? named : handle,
    nameKey: naming?.key ?? null,
    fields,
    typeAddress,
    url: typeAddress !== null && handle !== '' ? entryPath(typeAddress, handle) : null,
    translatable: onUnlessOff(row.translatable),
    templateSuffix: typeof row.template_suffix === 'string' && row.template_suffix !== '' ? row.template_suffix : null,
    publishedAt: row.published_at ? new Date(row.published_at as string | Date) : null,
    updatedAt: row.updated_at ? new Date(row.updated_at as string | Date) : null,
  };
}

/** What `toEntry` reads, of entry `e` and its type `d`. */
export const ENTRY_COLUMNS = () => [
  as(col('e.id'), 'id'),
  as(col('e.handle'), 'handle'),
  as(col('e.values'), 'entry_values'),
  as(col('d.type'), 'type'),
  as(col('d.fields'), 'entry_fields'),
  as(col('d.display_name_key'), 'display_name_key'),
  as(col('d.has_pages'), 'has_pages'),
  as(col('d.address'), 'address'),
  as(col('d.on_storefront'), 'on_storefront'),
  as(col('d.translatable'), 'translatable'),
  as(col('e.template_suffix'), 'template_suffix'),
  as(col('e.published_at'), 'published_at'),
  as(col('e.updated_at'), 'updated_at'),
];

/** The type an entry is of, joined as `d`. */
export const TYPE_OF_ENTRY = (): Condition =>
  and(
    compare(col('d.store_id'), '=', col('e.store_id')),
    compare(col('d.id'), '=', col('e.definition_id')),
    isNull(col('d.deleted_at')),
  );

/** Entry `e` of type `d` is one a visitor may see: visible, its date come, its type open to themes. */
export const LIVE_ENTRY = (entry = 'e'): Condition =>
  and(
    compare(col(`${entry}.status`), '=', 'published'),
    or(isNull(col(`${entry}.published_at`)), compare(col(`${entry}.published_at`), '<=', now())),
    or(isNull(col('d.on_storefront')), compare(col('d.on_storefront'), '=', true)),
    isNull(col(`${entry}.deleted_at`)),
  );

/** A type whose pages visitors can open. The same rule as `publishesPages`. */
export const PAGES_OF_TYPE = (type: string): Condition =>
  and(
    compare(col(`${type}.has_pages`), '=', true),
    isNotNull(col(`${type}.address`)),
    or(isNull(col(`${type}.on_storefront`)), compare(col(`${type}.on_storefront`), '=', true)),
    isNull(col(`${type}.deleted_at`)),
  );

export async function publishedEntries(
  query: Query,
  storeId: string,
  ids: readonly string[],
): Promise<readonly EntryRow[]> {
  if (ids.length === 0) return [];
  const rows = await query
    .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
    .select(...ENTRY_COLUMNS())
    .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd')
    .where('e.store_id', storeId)
    .whereCondition(LIVE_ENTRY())
    .whereIn('e.id', ids)
    .get();
  return rows.map(toEntry);
}

export async function libraryFiles(
  query: Query,
  storeId: string,
  ids: readonly string[],
  urlOf: FileUrl,
): Promise<readonly LibraryFileRow[]> {
  if (ids.length === 0) return [];
  const rows = await query
    .table<Row>('files', { scope: 'none' })
    .select('id', 'name', 'alt', 'mime_type', 'width', 'height', 'focal_x', 'focal_y', 'storage_key', 'content_version')
    .where('store_id', storeId)
    .whereNull('deleted_at')
    .whereIn('id', ids)
    .get();
  return rows.map((row) => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    src: urlOf(storeId, String(row.storage_key), (row.content_version as string | null) ?? null),
    mimeType: String(row.mime_type ?? ''),
    alt: String(row.alt ?? ''),
    width: (row.width as number | null) ?? null,
    height: (row.height as number | null) ?? null,
    focalPoint:
      row.focal_x === null || row.focal_x === undefined || row.focal_y === null || row.focal_y === undefined
        ? null
        : { x: Number(row.focal_x), y: Number(row.focal_y) },
  }));
}
