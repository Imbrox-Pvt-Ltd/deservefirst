/**
 * Content · infrastructure/sql-comment.repository.ts
 * Blog comments in SQL, and the one place a blog's comment policy is read.
 *
 * Every statement goes through the Query adapter with its tables declared, so
 * the tenant predicate is injected rather than remembered.
 * Layer: infrastructure.
 */

import { createHash } from 'node:crypto';

import type { ResourceDefinition } from '@deservefirst/contracts';

import { parseJsonArray, SqlAggregateRepository } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { and, as, col, compare, count, now, Query } from '../../../core/query';
import type {
  CommentHistoryEntry,
  CommentPolicyPort,
  CommentRepository,
  CommentSubject,
} from '../application/comment-service';
import { blogCommentResource, type PostCommentCount } from '../contracts/comments';
import type { SpamHistoryPort } from '../application/spam-check';
import { readCommentPolicy, type BlogComment, type CommentPolicy } from '../domain/comment';
import {
  comparableText,
  SPAM_THRESHOLD,
  verdictFrom,
  type SpamReason,
  type SpamVerdict,
} from '../domain/spam-score';

type Row = Record<string, unknown>;

const dateOrNull = (value: unknown): Date | null => (value ? new Date(value as string | Date) : null);

/** Null for a deleted comment: a hash of erased words would outlive them. */
const hashOfText = (body: string): string | null =>
  body === '' ? null : createHash('sha256').update(comparableText(body)).digest('hex');

const verdictOf = (row: Row): SpamVerdict | null =>
  row.spam_score == null
    ? null
    : verdictFrom(parseJsonArray<SpamReason>(row.spam_reasons));

export class SqlCommentRepository
  extends SqlAggregateRepository<BlogComment, Row>
  implements CommentRepository, SpamHistoryPort
{
  protected readonly tableName = 'blog_comments';
  protected readonly resource: ResourceDefinition = blogCommentResource;
  protected readonly operation = 'content.comments';

  protected toDomain(row: Row): BlogComment {
    return {
      id: String(row.id),
      postId: String(row.post_id),
      blogId: String(row.blog_id),
      authorName: String(row.author_name ?? ''),
      authorEmail: String(row.author_email ?? ''),
      body: String(row.body ?? ''),
      status: row.status as BlogComment['status'],
      ipHash: (row.ip_hash as string | null) ?? null,
      userAgent: (row.user_agent as string | null) ?? null,
      spam: verdictOf(row),
      createdAt: new Date(row.created_at as string | Date),
      publishedAt: dateOrNull(row.published_at),
      version: Number(row.version),
    };
  }

  protected toColumns(entity: BlogComment): Record<string, unknown> {
    return {
      post_id: entity.postId,
      blog_id: entity.blogId,
      author_name: entity.authorName,
      author_email: entity.authorEmail,
      body: entity.body,
      status: entity.status,
      ip_hash: entity.ipHash,
      user_agent: entity.userAgent,
      body_hash: hashOfText(entity.body),
      spam_score: entity.spam?.score ?? null,
      spam_reasons: entity.spam ? JSON.stringify(entity.spam.reasons) : null,
      created_at: entity.createdAt,
      published_at: entity.publishedAt,
    };
  }

  /** Oldest first, the order a conversation is read in. */
  async publishedForPost(postId: string, limit: number): Promise<readonly BlogComment[]> {
    const rows = await this.adapter
      .table<Row>('blog_comments')
      .where('post_id', postId)
      .where('status', 'published')
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .orderBy('id', 'ASC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /**
   * One grouped read for a whole blog, so a list of posts is not a query each.
   * Through the posts rather than `blog_id` here, so a post that moved still
   * counts under the blog it is in now.
   */
  async publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>> {
    const rows = await new Query(this.executor, this.dialect, {
      storeScopedTables: ['blog_comments', 'blog_posts'],
    })
      .table<Row>('blog_comments', { alias: 'c' })
      .select(col('c.post_id'), as(count(), 'total'))
      .join(
        'blog_posts',
        and(
          compare(col('p.store_id'), '=', col('c.store_id')),
          compare(col('p.id'), '=', col('c.post_id')),
        ),
        'p',
      )
      .where('p.blog_id', blogId)
      .where('c.status', 'published')
      .whereNull('c.deleted_at')
      .whereNull('p.deleted_at')
      .groupBy('c.post_id')
      .get();
    return new Map(rows.map((row) => [String(row.post_id), Number(row.total)]));
  }

  async countsForPosts(
    postIds: readonly string[],
  ): Promise<ReadonlyMap<string, PostCommentCount>> {
    const counts = new Map(postIds.map((id) => [id, { published: 0, pending: 0 }]));
    if (counts.size === 0) return counts;
    const rows = await this.adapter
      .table<Row>('blog_comments')
      .select('post_id', 'status', as(count(), 'total'))
      .whereIn('post_id', [...counts.keys()])
      .whereIn('status', ['published', 'pending'])
      .whereNull('deleted_at')
      .groupBy('post_id', 'status')
      .get();
    for (const row of rows) {
      const entry = counts.get(String(row.post_id));
      if (entry) entry[row.status as 'published' | 'pending'] = Number(row.total);
    }
    return counts;
  }

  async recentFrom(postId: string, ipHash: string, since: Date): Promise<readonly BlogComment[]> {
    const rows = await this.adapter
      .table<Row>('blog_comments')
      .where('post_id', postId)
      .where('ip_hash', ipHash)
      .where('created_at', '>=', since)
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .limit(20)
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  /** Writes the tombstone and hides it in one versioned statement. */
  async remove(tombstone: BlogComment, expectedVersion: number): Promise<boolean> {
    const affected = await this.adapter
      .table('blog_comments')
      .where('id', tombstone.id)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({
        ...(this.toColumns(tombstone) as Record<string, never>),
        version: tombstone.version,
        updated_at: now(),
        deleted_at: now(),
      });
    return affected > 0;
  }

  async otherPostsWithText(body: string, postId: string, since: Date): Promise<number> {
    const rows = await this.adapter
      .table<Row>('blog_comments')
      .select('post_id')
      .where('body_hash', hashOfText(body))
      .where('created_at', '>=', since)
      .whereNull('deleted_at')
      .limit(50)
      .get();
    return new Set(rows.map((row) => String(row.post_id)).filter((id) => id !== postId)).size;
  }

  async spamMarkedByStaff(ipHash: string, since: Date): Promise<number> {
    const rows = await this.adapter
      .table<Row>('blog_comments')
      .select('spam_score')
      .where('ip_hash', ipHash)
      .where('status', 'spam')
      .where('created_at', '>=', since)
      .whereNull('deleted_at')
      .limit(50)
      .get();
    return rows.filter((row) => Number(row.spam_score ?? 0) < SPAM_THRESHOLD).length;
  }

  async removeForPost(postId: string): Promise<void> {
    await this.adapter
      .table('blog_comments')
      .where('post_id', postId)
      .whereNull('deleted_at')
      .update({
        status: 'removed',
        author_name: '',
        author_email: '',
        body: '',
        ip_hash: null,
        user_agent: null,
        body_hash: null,
        published_at: null,
        updated_at: now(),
        deleted_at: now(),
      });
  }

  async refile(postId: string, blogId: string): Promise<void> {
    await this.adapter.table('blog_comments').where('post_id', postId).update({ blog_id: blogId });
  }
}

/** Reads around a comment: what it is under, and who did what to it. */
export class SqlCommentContext {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['blog_posts', 'blogs', 'blog_comments_timeline'],
    });
  }

  async subjects(postIds: readonly string[]): Promise<readonly CommentSubject[]> {
    if (postIds.length === 0) return [];
    const posts = await this.query
      .table<Row>('blog_posts')
      .select('id', 'title', 'handle', 'blog_id')
      .whereIn('id', [...postIds])
      .whereNull('deleted_at')
      .get();
    if (posts.length === 0) return [];
    const blogs = await this.query
      .table<Row>('blogs')
      .select('id', 'title', 'handle')
      .whereIn('id', [...new Set(posts.map((post) => String(post.blog_id)))])
      .whereNull('deleted_at')
      .get();
    const byId = new Map(blogs.map((blog) => [String(blog.id), blog]));
    return posts.map((post) => {
      const blog = byId.get(String(post.blog_id));
      return {
        postId: String(post.id),
        postTitle: String(post.title),
        blogTitle: blog ? String(blog.title) : null,
        path: blog ? `/blogs/${String(blog.handle)}/${String(post.handle)}` : null,
      };
    });
  }

  async history(commentId: string): Promise<readonly CommentHistoryEntry[]> {
    const rows = await this.query
      .table<Row>('blog_comments_timeline')
      .select('id', 'actor_id', 'changes', 'created_at')
      .where('owner_id', commentId)
      .orderBy('created_at', 'DESC')
      .limit(50)
      .get();
    return rows.map((row) => {
      const change = parseJsonArray<{ field: string; from: unknown; to: unknown }>(row.changes).find(
        (entry) => entry.field === 'status',
      );
      return {
        id: String(row.id),
        at: new Date(row.created_at as string | Date).toISOString(),
        actorId: (row.actor_id as string | null) ?? null,
        from: change?.from == null ? null : String(change.from),
        to: change?.to == null ? null : String(change.to),
      };
    });
  }
}

/**
 * A blog's comment policy, from the `blogs.comment_policy` column that already
 * exists. The only reader comments have; a different source replaces this class
 * and nothing else.
 */
export class SqlCommentPolicy implements CommentPolicyPort {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['blogs', 'blog_posts'] });
  }

  async policyOf(blogId: string): Promise<CommentPolicy> {
    const row = await this.query
      .table<Row>('blogs')
      .select(col('comment_policy'))
      .where('id', blogId)
      .whereNull('deleted_at')
      .first();
    return readCommentPolicy(row?.comment_policy);
  }

  async policyForPost(postId: string): Promise<CommentPolicy> {
    const post = await this.query
      .table<Row>('blog_posts')
      .select('blog_id')
      .where('id', postId)
      .whereNull('deleted_at')
      .first();
    return post ? this.policyOf(String(post.blog_id)) : 'disabled';
  }
}
