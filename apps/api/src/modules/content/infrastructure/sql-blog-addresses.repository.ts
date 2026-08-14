/**
 * Content · infrastructure/sql-blog-addresses.repository.ts
 * Every address a blog's posts answer at, in one language (**B62-004**).
 *
 * This exists because of the fan-out. A blog's handle is a SEGMENT of every one
 * of its posts' addresses, so moving it moves `/fr-ca/blogs/{blog}/{post}` for
 * every post underneath — and each of those old addresses needs a redirect, or
 * a merchant who renames one blog silently breaks every link anyone ever shared
 * to anything in it.
 *
 * Two rules decide what belongs in the answer, and both are about not writing
 * rules for URLs that never existed:
 *
 *   · **LIVE posts only.** A draft post has no address, and a scheduled one has
 *     not been served yet, so no link to it can exist. `published_at <= now`
 *     is the same condition the storefront's `LIVE_ARTICLE` applies, written
 *     out here because content may not import the storefront's SQL.
 *   · **The address IN THIS LANGUAGE**, which is the post's translated handle
 *     when it has a published one and its source handle otherwise — exactly
 *     what the router serves. Anything else would redirect from a URL nobody
 *     could have held.
 *
 * A LEFT JOIN rather than two queries and a merge: a blog with two hundred
 * posts is one round trip, and the fan-out is already writing two hundred rows.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { and, as, col, compare, isNotNull, now as sqlNow, Query } from '../../../core/query';

type Row = Record<string, unknown>;

export class SqlBlogPostAddresses {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    /**
     * Both tables declared, and both named literally.
     *
     * The guard refuses a read of a store-scoped table with no tenant
     * predicate, and it can only do that for the tables it is told about — the
     * same argument B31-002 made when a list that had drifted cost every
     * storefront read its scoping.
     */
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['blog_posts', 'blog_posts_translations'],
    });
  }

  /**
   * The handle each live post answers at in `locale`, newest first.
   *
   * Handles rather than whole rows: the caller builds URLs and needs nothing
   * else, and a post's body has no business being read to write a redirect.
   */
  async addressesIn(blogId: string, locale: string): Promise<readonly string[]> {
    const rows = await this.query
      .table<Row>('blog_posts', { alias: 'p' })
      .select(col('p.handle'), as(col('t.value'), 'translated'))
      .leftJoin(
        'blog_posts_translations',
        and(
          compare(col('t.store_id'), '=', col('p.store_id')),
          compare(col('t.owner_id'), '=', col('p.id')),
          compare(col('t.field'), '=', 'handle'),
          compare(col('t.status'), '=', 'published'),
          compare(col('t.locale'), '=', locale),
        ),
        't',
      )
      .where('p.blog_id', blogId)
      .where('p.status', 'published')
      .whereCondition(and(isNotNull(col('p.published_at')), compare(col('p.published_at'), '<=', sqlNow())))
      .whereNull('p.deleted_at')
      .orderBy('p.updated_at', 'DESC')
      .limit(50000)
      .get();

    /**
     * The choice is made here rather than in a `COALESCE`, because "a blank
     * translation counts as none" is the same rule the router applies and it
     * belongs in one language rather than two: `/fr-ca/blogs/news/` is not an
     * address, so an empty row falls back to the source handle.
     */
    return rows.map((row) => {
      const translated = String(row.translated ?? '').trim();
      return translated === '' ? String(row.handle) : translated;
    });
  }
}
