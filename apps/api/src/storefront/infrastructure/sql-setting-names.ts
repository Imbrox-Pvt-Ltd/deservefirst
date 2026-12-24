/**
 * Storefront · infrastructure/sql-setting-names.ts
 * Which records theme settings mean by the names they hold.
 *
 * Answers with ids only, for this store and for what was not deleted. Whether a
 * visitor may see the record is asked by whoever reads it. An entry is also found
 * by a handle it had before, unless another has that handle today.
 * Layer: infrastructure.
 */

import { and, as, col, compare, type Query } from '../../core/query';
import type { NamedKind } from '../domain/entry-loaders';
import { TYPE_OF_ENTRY } from './sql-custom-data';

type Row = Record<string, unknown>;

/** `news/first-post`, `recipe/apple-pie`: a name that is only unique inside another. */
function inside(names: readonly string[]) {
  const pairs = names.map((name) => [name, ...name.split('/')] as const).filter((parts) => parts.length === 3 && parts[1] && parts[2]);
  return {
    wanted: new Set(pairs.map(([name]) => name)),
    outer: [...new Set(pairs.map(([, outer]) => outer!))],
    inner: [...new Set(pairs.map(([, , inner]) => inner!))],
  };
}

const answers = (rows: readonly Row[], wanted: ReadonlySet<string>): ReadonlyMap<string, string> =>
  new Map(
    rows
      .map((row) => [row.outer === undefined ? String(row.handle) : `${String(row.outer)}/${String(row.handle)}`, String(row.id)] as const)
      .filter(([name]) => wanted.has(name)),
  );

export async function idsNamed(
  query: Query,
  storeId: string,
  kind: NamedKind,
  names: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (kind === 'page' || kind === 'blog') {
    if (names.length === 0) return new Map();
    const rows = await query
      .table<Row>(kind === 'page' ? 'pages' : 'blogs', { scope: 'none' })
      .select('id', 'handle')
      .where('store_id', storeId)
      .whereNull('deleted_at')
      .whereIn('handle', [...names])
      .get();
    return answers(rows, new Set(names));
  }

  const { wanted, outer, inner } = inside(names);
  if (wanted.size === 0) return new Map();
  const isPost = kind === 'article';
  const rows = await query
    .table<Row>(isPost ? 'blog_posts' : 'metaobject_entries', { scope: 'none', alias: 'e' })
    .select(as(col('e.id'), 'id'), as(col('e.handle'), 'handle'), as(col(isPost ? 'd.handle' : 'd.type'), 'outer'))
    .join(isPost ? 'blogs' : 'metaobject_definitions', isPost ? compare(col('d.id'), '=', col('e.blog_id')) : TYPE_OF_ENTRY(), 'd')
    .where('e.store_id', storeId)
    .where('d.store_id', storeId)
    .whereNull('e.deleted_at')
    .whereNull('d.deleted_at')
    .whereIn(isPost ? 'd.handle' : 'd.type', outer)
    .whereIn('e.handle', inner)
    .get();
  const found = answers(rows, wanted);
  if (isPost) return found;
  const missing = names.filter((name) => wanted.has(name) && !found.has(name));
  const renamed = await entriesOnceNamed(query, storeId, missing);
  return new Map([...found, ...[...renamed].map(([name, { id }]) => [name, id] as const)]);
}

/** Entries by a `type/handle` they had before, for names that nothing has today. */
export async function entriesOnceNamed(
  query: Query,
  storeId: string,
  names: readonly string[],
): Promise<ReadonlyMap<string, { readonly id: string; readonly handle: string }>> {
  const { wanted, outer, inner } = inside(names);
  if (wanted.size === 0) return new Map();
  const rows = await query
    .table<Row>('earlier_handles', { scope: 'none', alias: 'h' })
    .select(as(col('h.was'), 'handle'), as(col('d.type'), 'outer'), as(col('e.id'), 'id'), as(col('e.handle'), 'now'))
    .join('metaobject_entries', and(compare(col('e.id'), '=', col('h.subject_id')), compare(col('e.store_id'), '=', col('h.store_id'))), 'e')
    .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd')
    .where('h.store_id', storeId)
    .where('h.kind', 'entry')
    .whereNull('e.deleted_at')
    .whereNotNull('e.handle')
    .whereIn('d.type', outer)
    .whereIn('h.was', inner)
    .get();
  const now = new Map(rows.map((row) => [String(row.id), String(row.now)]));
  return new Map([...answers(rows, wanted)].map(([name, id]) => [name, { id, handle: now.get(id)! }]));
}
