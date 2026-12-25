/**
 * Storefront · infrastructure/content-changes.ts
 * Whether anything a page may show has changed since it was made.
 *
 * Asked only before an old page stands in for one that cannot be rendered. This
 * process hears of its own writes at once; this is how it learns of another's.
 * Every change to a record moves `updated_at` or sets `deleted_at`.
 * Layer: infrastructure.
 */

import { Query, col, compare, or } from '../../core/query';
import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { requireStoreContext } from '../../core/tenant-context';
import type { StorefrontSurface } from '../domain';

const CONTENT = ['blog_posts', 'pages', 'blogs', 'menus', 'policies', 'metafield_definitions', 'metaobject_definitions', 'metaobject_entries'] as const;
const CATALOG = ['products', 'collections'] as const;

/** The rows carry the database's clock and the question carries this machine's. */
const CLOCKS_MS = 5_000;

export async function changedSince(
  executor: QueryExecutor,
  dialect: SqlDialect,
  since: Date,
  surface: StorefrontSurface,
): Promise<boolean> {
  const from = new Date(since.getTime() - CLOCKS_MS);
  const query = new Query(executor, dialect, {
    storeScopedTables: [...CONTENT, ...CATALOG, 'blog_comments'],
  });
  for (const table of [...(surface.content ? CONTENT : []), ...(surface.catalog ? CATALOG : [])]) {
    const changed = await query
      .table<{ id: string }>(table)
      .select('id')
      .whereCondition(
        or(compare(col('updated_at'), '>=', from), compare(col('deleted_at'), '>=', from)),
      )
      .first();
    if (changed) return true;
  }
  // The store's own row: its name, its brand, and the fields on the shop itself.
  const store = await query
    .table<{ id: string }>('stores', { scope: 'none' })
    .select('id')
    .where('id', requireStoreContext('storefront.changes').storeId as string)
    .whereCondition(compare(col('updated_at'), '>=', from))
    .first();
  if (store) return true;
  if (!surface.content) return false;
  // A new comment is not a change: any stranger can leave one, held for review.
  const moderated = await query
    .table<{ id: string }>('blog_comments')
    .select('id')
    .whereCondition(compare(col('updated_at'), '>=', from))
    .whereCondition(compare(col('updated_at'), '>', col('created_at')))
    .first();
  return Boolean(moderated);
}
