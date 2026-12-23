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

import { sanitiseRichText } from '@deservefirst/contracts';

import { and, as, col, compare, isNull, now, or, type Condition, type Query } from '../../core/query';
import { canNameEntry, valueTypeOf, type MetaobjectFieldDefinition } from '../../modules/content/contracts';
import { safeUrl, type EntryRow, type LibraryFileRow, type MetafieldRow } from '../domain';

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

function shown(type: MetaobjectFieldDefinition['type'], value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (type === 'rich_text') return sanitiseRichText(String(value), 'staffContent').html;
  if (type === 'url') return safeUrl(String(value));
  return value;
}

export function toEntry(row: Row): EntryRow {
  const values = (parsed(row.entry_values) ?? {}) as Readonly<Record<string, unknown>>;
  const definitions = (parsed(row.entry_fields) ?? []) as readonly MetaobjectFieldDefinition[];
  const type = String(row.type);
  const handle = String(row.handle ?? '');
  const naming = definitions.find(({ key, type: kind }) => key === row.display_name_key && canNameEntry(kind));
  const named = naming && values[naming.key];
  const fields: Record<string, MetafieldRow> = {};
  for (const field of definitions) {
    fields[field.key] = {
      namespace: type,
      key: field.key,
      type: valueTypeOf(field.type),
      value: shown(field.type, values[field.key]),
    };
  }
  return {
    id: String(row.id),
    handle,
    type,
    name: typeof named === 'string' && named.trim() !== '' ? named : handle,
    fields,
  };
}

/** Entry `e` of type `d` is one a visitor may see: visible, its date come, its type open to themes. */
export const LIVE_ENTRY = (): Condition =>
  and(
    compare(col('e.status'), '=', 'published'),
    or(isNull(col('e.published_at')), compare(col('e.published_at'), '<=', now())),
    or(isNull(col('d.on_storefront')), compare(col('d.on_storefront'), '=', true)),
    isNull(col('e.deleted_at')),
  );

export async function publishedEntries(
  query: Query,
  storeId: string,
  ids: readonly string[],
): Promise<readonly EntryRow[]> {
  if (ids.length === 0) return [];
  const rows = await query
    .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
    .select(
      as(col('e.id'), 'id'),
      as(col('e.handle'), 'handle'),
      as(col('e.values'), 'entry_values'),
      as(col('d.type'), 'type'),
      as(col('d.fields'), 'entry_fields'),
      as(col('d.display_name_key'), 'display_name_key'),
    )
    .join(
      'metaobject_definitions',
      and(
        compare(col('d.store_id'), '=', col('e.store_id')),
        compare(col('d.id'), '=', col('e.definition_id')),
        isNull(col('d.deleted_at')),
      ),
      'd',
    )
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
    .select('id', 'name', 'alt', 'mime_type', 'width', 'height', 'storage_key', 'content_version')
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
  }));
}
