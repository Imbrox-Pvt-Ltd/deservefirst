/**
 * Content · infrastructure/sql-blog.repository.ts
 * Blogs and their posts, as rows.
 *
 * Two things here are more than a mapping. A post list can be narrowed by a
 * tag or by what readers can see, and neither is a column the list engine could
 * compare: a tag is a row in the satellite table and "scheduled" is a status
 * AND a date. Both become conditions in the same statement as every other
 * filter, so a page is never short and a cursor never skips.
 *
 * And a deleted record gives its handle back. The unique index covers deleted
 * rows, so without this a merchant who deleted `spring-sale` and wrote it again
 * would be given `spring-sale-2` with nothing on screen to explain it.
 * Layer: infrastructure.
 */

import type { Connection, FilterToken, ListQuery, ResourceDefinition } from '@deservefirst/contracts';

import { SqlAggregateRepository } from '../../../core/database';
import type { SortThrough } from '../../../core/list-engine';
import type { VersionedAggregate } from '../../../core/database/aggregate-repository';
import {
  and,
  ciEquals,
  col,
  compare,
  exists,
  isNotNull,
  isNull,
  now as sqlNow,
  or,
  Query,
  type Condition,
} from '../../../core/query';
import type { PostAuthor, PostStore } from '../application';
import { blogPostResource, blogResource } from '../contracts';
import { ContentInvariantError, type Blog, type BlogPost } from '../domain';

const dateOf = (value: unknown): Date | null =>
  value === null || value === undefined ? null : new Date(value as string);
const textOf = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);
const numberOf = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

/** A repository whose deletes release the handle and whose writes read back. */
abstract class HandledRepository<
  TDomain extends VersionedAggregate & { readonly handle: string },
> extends SqlAggregateRepository<TDomain, Record<string, unknown>> {
  /** Read back, so the caller sees the timestamps the database wrote. */
  override async insert(entity: TDomain): Promise<TDomain> {
    await super.insert(entity);
    return (await this.findById(entity.id)) ?? entity;
  }

  override async update(entity: TDomain, expectedVersion: number): Promise<TDomain> {
    await super.update(entity, expectedVersion);
    return (await this.findById(entity.id)) ?? entity;
  }

  override async softDelete(id: string): Promise<void> {
    await this.adapter
      .table(this.tableName)
      .where('id', id)
      .whereNull('deleted_at')
      // The id alone: unique by construction, and never an address a post had.
      .update({ handle: `deleted--${id}`, deleted_at: sqlNow() });
  }
}

export class SqlBlogRepository extends HandledRepository<Blog> {
  protected readonly tableName = 'blogs';
  protected readonly resource: ResourceDefinition = blogResource;
  protected readonly operation = 'content.blogs';

  protected toDomain(row: Record<string, unknown>): Blog {
    return {
      id: String(row.id),
      handle: String(row.handle),
      title: String(row.title),
      commentPolicy: (textOf(row.comment_policy) ?? 'closed') as Blog['commentPolicy'],
      templateSuffix: textOf(row.template_suffix),
      createdAt: dateOf(row.created_at),
      updatedAt: dateOf(row.updated_at),
      version: Number(row.version),
    };
  }

  protected toColumns(entity: Blog): Record<string, unknown> {
    return {
      handle: entity.handle,
      title: entity.title,
      comment_policy: entity.commentPolicy,
      template_suffix: entity.templateSuffix ?? null,
    };
  }
}

/** Names a merchant or a client may filter by, and the field each one means. */
const FILTER_ALIASES: Readonly<Record<string, string>> = { blog: 'blogId', authorName: 'author' };

export class SqlBlogPostRepository extends HandledRepository<BlogPost> implements PostStore {
  protected readonly tableName = 'blog_posts';
  protected readonly resource: ResourceDefinition = blogPostResource;
  protected readonly operation = 'content.blog_posts';

  protected toDomain(row: Record<string, unknown>): BlogPost {
    const fileId = textOf(row.image_file_id);
    return {
      id: String(row.id),
      handle: String(row.handle),
      blogId: String(row.blog_id),
      title: String(row.title),
      body: textOf(row.body) ?? '',
      excerpt: textOf(row.excerpt),
      author: textOf(row.author),
      authorUserId: textOf(row.author_user_id),
      image: fileId
        ? {
            fileId,
            url: textOf(row.image_url) ?? '',
            alt: textOf(row.image_alt) ?? '',
            width: numberOf(row.image_width),
            height: numberOf(row.image_height),
          }
        : null,
      templateSuffix: textOf(row.template_suffix),
      status: row.status as BlogPost['status'],
      publishedAt: dateOf(row.published_at),
      announcedAt: dateOf(row.announced_at),
      createdAt: dateOf(row.created_at),
      updatedAt: dateOf(row.updated_at),
      version: Number(row.version),
    };
  }

  protected toColumns(entity: BlogPost): Record<string, unknown> {
    return {
      handle: entity.handle,
      blog_id: entity.blogId,
      title: entity.title,
      body: entity.body,
      excerpt: entity.excerpt,
      author: entity.author,
      author_user_id: entity.authorUserId ?? null,
      image_file_id: entity.image?.fileId ?? null,
      image_url: entity.image?.url ?? null,
      image_alt: entity.image?.alt ?? null,
      image_width: entity.image?.width ?? null,
      image_height: entity.image?.height ?? null,
      template_suffix: entity.templateSuffix ?? null,
      status: entity.status,
      published_at: entity.publishedAt,
      announced_at: entity.announcedAt ?? null,
    };
  }

  /**
   * The list, with the two filters that are not columns.
   *
   * Column selection is ignored: the caller gets whole posts, and a projection
   * that left out the body would hand back a post claiming to have none.
   */
  override async list(
    query: ListQuery,
    more: readonly Condition[] = [],
    through?: SortThrough,
  ): Promise<Connection<BlogPost>> {
    const filters: FilterToken[] = [];
    const conditions: Condition[] = [...more];
    for (const filter of query.filters) {
      if (filter.field === 'tag') {
        conditions.push(this.tagged(filter.value, filter.operator === ':!'));
      } else if (filter.field === 'visibility') {
        conditions.push(visibility(filter.value));
      } else {
        filters.push({ ...filter, field: FILTER_ALIASES[filter.field] ?? filter.field });
      }
    }
    return super.list({ ...query, filters, columns: [] }, conditions, through);
  }

  private tagged(tag: string, negated: boolean): Condition {
    const tags = new Query(this.executor, this.dialect, { storeScopedTables: [] })
      .table('blog_posts_tags', { scope: 'none', alias: 't' })
      .select(col('t.id'))
      .where('t.store_id', this.storeId() as string)
      .whereCondition(compare(col('t.owner_id'), '=', col('blog_posts.id')))
      .whereCondition(ciEquals('t.tag', tag));
    return exists(tags, negated);
  }

  async countIn(blogId: string): Promise<number> {
    return this.adapter
      .table(this.tableName)
      .where('blog_id', blogId)
      .whereNull('deleted_at')
      .count();
  }

  async idsIn(blogId: string): Promise<readonly string[]> {
    const rows = await this.adapter
      .table<{ id: string }>(this.tableName)
      .select('id')
      .where('blog_id', blogId)
      .whereNull('deleted_at')
      .orderBy('id', 'ASC')
      .get();
    return rows.map((row) => String(row.id));
  }

  async authorsInUse(): Promise<readonly PostAuthor[]> {
    const rows = await this.adapter
      .table<{ author: string }>(this.tableName)
      .distinct()
      .select('author')
      .whereNotNull('author')
      .whereNull('deleted_at')
      .orderBy('author', 'ASC')
      .limit(500)
      .get();
    // The name only. An account id here may belong to somebody who has left.
    return rows.map((row) => ({ authorName: String(row.author), authorUserId: null }));
  }

  /**
   * Claims posts whose date has passed and that nobody has been told about.
   *
   * The UPDATE carries `announced_at IS NULL`, so of two schedulers reading the
   * same row exactly one changes it — the page scheduler's argument, with a
   * date where it has a version. The version is left alone: an editor open on
   * the post has not been overtaken by anything it needs to know about.
   */
  async claimNewlyVisible(at: Date, limit = 200): Promise<readonly BlogPost[]> {
    const rows = await this.adapter
      .table<Record<string, unknown>>(this.tableName)
      .where('status', 'published')
      .whereNull('announced_at')
      .whereNotNull('published_at')
      .where('published_at', '<=', at)
      .whereNull('deleted_at')
      .orderBy('published_at', 'ASC')
      .limit(limit)
      .get();

    const claimed: BlogPost[] = [];
    for (const row of rows) {
      const affected = await this.adapter
        .table(this.tableName)
        .where('id', String(row.id))
        .whereNull('announced_at')
        .update({ announced_at: at });
      if (affected > 0) claimed.push(this.toDomain(row));
    }
    return claimed;
  }
}

/** What readers can see now, as the admin's Visibility filter words it. */
function visibility(value: string): Condition {
  const published = compare(col('status'), '=', 'published');
  const date = col('published_at');
  switch (value) {
    case 'visible':
      return and(published, isNotNull(date), compare(date, '<=', sqlNow()));
    case 'scheduled':
      return and(published, isNotNull(date), compare(date, '>', sqlNow()));
    case 'hidden':
      return or(compare(col('status'), '=', 'draft'), isNull(date), compare(date, '>', sqlNow()));
    default:
      throw new ContentInvariantError(
        'visibility',
        'must be visible, hidden or scheduled',
        'blogPost.visibility.unknown',
      );
  }
}
