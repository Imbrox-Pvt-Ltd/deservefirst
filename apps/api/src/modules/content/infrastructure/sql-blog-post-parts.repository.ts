/**
 * Content · infrastructure/sql-blog-post-parts.repository.ts
 * What hangs off a post: its tags and its saved versions.
 *
 * The tags go in `blog_posts_tags`, which the entity toolkit has provisioned
 * and the storefront has read since the entity was declared, with nothing able
 * to write a row. The versions are the page's table one entity along, and
 * append-only for the page's reason: a history that can be edited is not one.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { as, col, compare, contains, countDistinct, Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { BlogPostRevision, BlogPostRevisionPort, PostTagPort } from '../application';
import { snapshotFrom } from './field-snapshot';

type Row = Record<string, unknown>;

/** A picker offers this many; beyond it a merchant types to narrow. */
const PICKER_LIMIT = 250;

export class SqlBlogPostTags implements PostTagPort {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['blog_posts_tags', 'blog_posts'],
    });
  }

  async forOwners(postIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    const tags = new Map<string, string[]>();
    if (postIds.length === 0) return tags;
    const rows = await this.query
      .table<Row>('blog_posts_tags')
      .select('owner_id', 'tag')
      .whereIn('owner_id', [...postIds])
      .orderBy('tag', 'ASC')
      .get();
    for (const row of rows) {
      const owner = String(row.owner_id);
      tags.set(owner, [...(tags.get(owner) ?? []), String(row.tag)]);
    }
    return tags;
  }

  /** Only the difference is written, so an unchanged tag keeps its row. */
  async replace(postId: string, tags: readonly string[]): Promise<void> {
    const held = (await this.forOwners([postId])).get(postId) ?? [];
    const gone = held.filter((tag) => !tags.includes(tag));
    const added = tags.filter((tag) => !held.includes(tag));

    if (gone.length > 0) {
      await this.query
        .table('blog_posts_tags')
        .where('owner_id', postId)
        .whereIn('tag', gone)
        .delete();
    }
    if (added.length > 0) {
      await this.query
        .table('blog_posts_tags')
        .insert(added.map((tag) => ({ id: randomUUID(), owner_id: postId, tag })));
    }
  }

  async all(
    options: { blogId?: string; search?: string; mostUsed?: boolean } = {},
  ): Promise<readonly string[]> {
    // Through the posts, so a tag only a deleted post carried is not offered.
    const query = this.query
      .table<Row>('blog_posts_tags', { alias: 't' })
      .select(as(col('t.tag'), 'tag'), as(countDistinct('p.id'), 'posts'))
      .join('blog_posts', compare(col('p.id'), '=', col('t.owner_id')), 'p')
      .whereNull('p.deleted_at')
      .groupBy('t.tag')
      .limit(PICKER_LIMIT);
    if (options.mostUsed) query.orderByAlias('posts', 'DESC');
    query.orderBy('t.tag', 'ASC');
    if (options.blogId) query.where('p.blog_id', options.blogId);
    if (options.search?.trim()) query.whereCondition(contains('t.tag', options.search.trim()));

    // Two posts may spell one tag differently; a picker shows it once.
    const seen = new Map<string, string>();
    for (const row of await query.get()) {
      const tag = String(row.tag);
      if (!seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
    return [...seen.values()];
  }
}

export class SqlBlogPostRevisions implements BlogPostRevisionPort {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['blog_post_revisions'] });
  }

  private revisions() {
    requireStoreContext('content.blog_posts.revisions');
    return this.query.table<Row>('blog_post_revisions');
  }

  private toRevision(row: Row): BlogPostRevision {
    const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
    return {
      id: String(row.id),
      postId: String(row.post_id),
      postVersion: Number(row.post_version),
      title: String(row.title ?? ''),
      body: text(row.body) ?? '',
      excerpt: text(row.excerpt),
      customFields: snapshotFrom(row.custom_fields),
      authorName: text(row.author_name),
      reason: row.reason === 'restored' ? 'restored' : 'saved',
      restoredFromVersion:
        row.restored_from_version === null || row.restored_from_version === undefined
          ? null
          : Number(row.restored_from_version),
      createdAt: new Date(row.created_at as string).toISOString(),
    };
  }

  async append(revision: Omit<BlogPostRevision, 'id' | 'createdAt'>): Promise<void> {
    await this.revisions().insert([
      {
        id: randomUUID(),
        post_id: revision.postId,
        post_version: revision.postVersion,
        title: revision.title,
        body: revision.body,
        excerpt: revision.excerpt,
        custom_fields: revision.customFields ? JSON.stringify(revision.customFields) : null,
        author_name: revision.authorName,
        reason: revision.reason,
        restored_from_version: revision.restoredFromVersion,
      },
    ]);
  }

  async list(postId: string, limit = 25): Promise<readonly BlogPostRevision[]> {
    const rows = await this.revisions()
      .where('post_id', postId)
      .whereNull('deleted_at')
      .orderBy('post_version', 'DESC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toRevision(row));
  }

  /** By post as well as id, so one post's editor cannot restore another's words. */
  async find(postId: string, revisionId: string): Promise<BlogPostRevision | null> {
    const row = await this.revisions()
      .where('post_id', postId)
      .where('id', revisionId)
      .whereNull('deleted_at')
      .first();
    return row ? this.toRevision(row) : null;
  }
}
