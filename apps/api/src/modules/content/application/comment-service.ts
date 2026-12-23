/**
 * Content · application/comment-service.ts
 * Taking a comment from a visitor, and moderating it.
 *
 * Moderation carries no version from the caller. "This is spam" is a judgement
 * about the comment, not an edit of the copy on somebody's screen, and a
 * comment's words never change; two moderators agreeing is not a conflict.
 * The write is still versioned against the row this service just read.
 * Layer: application.
 */

import { StaleWriteError } from '../../../core/entity-toolkit/base-entity';
import type { ToolkitPorts } from '../../../core/entity-toolkit';
import {
  assertCommentValid,
  cleanCommentText,
  moderated,
  statusOnArrival,
  type BlogComment,
  type CommentAction,
  type CommentPolicy,
} from '../domain/comment';
import { ContentInvariantError } from '../domain/content';
import { CONTENT_EVENTS } from '../events';
import {
  COMMENT_LIMITS,
  type CommentEventPayload,
  type PostCommentCount,
  type PostCommentCountPort,
} from '../contracts/comments';
import { ContentNotFoundError } from './index';
import { checkWithin, type SpamCheckPort } from './spam-check';

export interface CommentRepository {
  findById(id: string): Promise<BlogComment | null>;
  insert(comment: BlogComment): Promise<BlogComment>;
  update(comment: BlogComment, expectedVersion: number): Promise<BlogComment>;
  remove(tombstone: BlogComment, expectedVersion: number): Promise<boolean>;
  publishedForPost(postId: string, limit: number): Promise<readonly BlogComment[]>;
  publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>>;
  countsForPosts(postIds: readonly string[]): Promise<ReadonlyMap<string, PostCommentCount>>;
  recentFrom(postId: string, ipHash: string, since: Date): Promise<readonly BlogComment[]>;
  removeForPost(postId: string): Promise<void>;
  refile(postId: string, blogId: string): Promise<void>;
}

/** Where a blog's policy comes from. An unknown blog answers `disabled`. */
export interface CommentPolicyPort {
  policyOf(blogId: string): Promise<CommentPolicy>;
  /** By post, because a post can be moved to another blog after it was commented on. */
  policyForPost(postId: string): Promise<CommentPolicy>;
}

export interface CommentSubject {
  readonly postId: string;
  readonly postTitle: string;
  readonly blogTitle: string | null;
  readonly path: string | null;
}

export interface CommentHistoryEntry {
  readonly id: string;
  readonly at: string;
  readonly actorId: string | null;
  readonly from: string | null;
  readonly to: string | null;
}

export interface CommentSubmission {
  readonly postId: string;
  readonly blogId: string;
  readonly authorName: string;
  readonly authorEmail: string;
  readonly body: string;
  /** Already hashed: a raw address never enters this module. */
  readonly ipHash: string | null;
  readonly userAgent: string | null;
  /** The hidden field was filled in. */
  readonly trapped?: boolean;
  /** How long the visitor had the form, when that is known. */
  readonly elapsedMs?: number | null;
}

export interface BulkModerationResult {
  readonly succeeded: readonly string[];
  readonly failed: readonly string[];
}

/** The same words from the same sender this soon is a double click. */
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
/** A ceiling on one page's read, not a page size; themes paginate. */
export const MAX_COMMENTS_PER_POST = 1000;
export const MAX_BULK_COMMENTS = 100;

export class CommentService implements PostCommentCountPort {
  constructor(
    private readonly comments: CommentRepository,
    private readonly policies: CommentPolicyPort,
    private readonly toolkit: ToolkitPorts,
    private readonly spam?: SpamCheckPort,
  ) {}

  async get(id: string): Promise<BlogComment> {
    const comment = await this.comments.findById(id);
    if (!comment) throw new ContentNotFoundError('BlogComment', id);
    return comment;
  }

  policyOf(blogId: string): Promise<CommentPolicy> {
    return this.policies.policyOf(blogId);
  }

  published(postId: string): Promise<readonly BlogComment[]> {
    return this.comments.publishedForPost(postId, MAX_COMMENTS_PER_POST);
  }

  publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>> {
    return this.comments.publishedCounts(blogId);
  }

  countsForPosts(postIds: readonly string[]): Promise<ReadonlyMap<string, PostCommentCount>> {
    return this.comments.countsForPosts(postIds);
  }

  /** Null when the blog takes no comments; the policy is read here, at the write. */
  async submit(input: CommentSubmission): Promise<BlogComment | null> {
    const policy = await this.policies.policyOf(input.blogId);
    if (policy === 'disabled') return null;

    const at = this.toolkit.now();
    const draft: BlogComment = {
      id: this.toolkit.newId(),
      postId: input.postId,
      blogId: input.blogId,
      authorName: cleanCommentText(input.authorName).replace(/\s+/g, ' '),
      authorEmail: cleanCommentText(input.authorEmail),
      body: cleanCommentText(input.body),
      status: 'pending',
      ipHash: input.ipHash,
      userAgent: input.userAgent
        ? cleanCommentText(input.userAgent).slice(0, COMMENT_LIMITS.userAgent)
        : null,
      spam: null,
      createdAt: at,
      publishedAt: null,
      version: 1,
    };
    assertCommentValid(draft);

    if (draft.ipHash) {
      const recent = await this.comments.recentFrom(
        draft.postId,
        draft.ipHash,
        new Date(at.getTime() - DUPLICATE_WINDOW_MS),
      );
      const twin = recent.find(
        (entry) => entry.body === draft.body && entry.authorEmail === draft.authorEmail,
      );
      if (twin) return twin;
    }

    const spam = this.spam
      ? await checkWithin(this.spam, {
          postId: draft.postId,
          authorName: draft.authorName,
          body: draft.body,
          ipHash: draft.ipHash,
          trapped: input.trapped ?? false,
          elapsedMs: input.elapsedMs ?? null,
          at,
        })
      : null;
    const status = spam?.spam ? 'spam' : statusOnArrival(policy);
    const comment: BlogComment = {
      ...draft,
      spam,
      status,
      publishedAt: status === 'published' ? at : null,
    };

    await this.comments.insert(comment);
    await this.record(comment.id, 'Comment submitted', null, status);
    await this.announce(CONTENT_EVENTS.commentSubmitted, comment);
    if (status === 'published') await this.announce(CONTENT_EVENTS.commentPublished, comment);
    return comment;
  }

  /**
   * `expected` is the version the moderator was looking at. With it, a decision
   * taken on a stale screen is a conflict rather than an overwrite.
   */
  async moderate(id: string, action: CommentAction, expected?: number): Promise<BlogComment> {
    const current = await this.get(id);
    if (expected !== undefined && expected !== current.version) {
      throw new StaleWriteError('BlogComment', id, expected, current.version);
    }
    const policy =
      action === 'not_spam' ? await this.policies.policyForPost(current.postId) : 'moderated';
    const next = moderated(current, action, policy, this.toolkit.now());
    // Already there. No write, and no audit line claiming something happened.
    if (next === current) return current;

    if (next.status === 'removed') {
      if (!(await this.comments.remove(next, current.version))) {
        throw new ContentNotFoundError('BlogComment', id);
      }
    } else {
      await this.comments.update(next, current.version);
    }

    await this.record(id, `Comment ${next.status}`, current.status, next.status);
    if (next.status === 'published') {
      await this.announce(CONTENT_EVENTS.commentPublished, next);
    } else if (current.status === 'published') {
      await this.announce(CONTENT_EVENTS.commentHidden, next);
    }
    return next;
  }

  /**
   * One at a time, reporting each. A selection holding one comment a colleague
   * already deleted should not refuse the other forty-nine.
   */
  async moderateMany(ids: readonly string[], action: CommentAction): Promise<BulkModerationResult> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) throw new ContentInvariantError('ids', 'choose at least one comment', 'content.error.noComments');
    if (unique.length > MAX_BULK_COMMENTS) {
      throw new ContentInvariantError('ids', `choose at most ${MAX_BULK_COMMENTS} comments`, 'blogPost.bulk.size', { max: MAX_BULK_COMMENTS });
    }
    const succeeded: string[] = [];
    const failed: string[] = [];
    for (const id of unique) {
      try {
        await this.moderate(id, action);
        succeeded.push(id);
      } catch (error) {
        // Only what one comment can cause. A database that is down is not
        // "50 comments failed", so anything else propagates.
        const name = (error as Error).name;
        if (name !== 'ContentNotFoundError' && name !== 'StaleWriteError') throw error;
        failed.push(id);
      }
    }
    return { succeeded, failed };
  }

  /** A deleted post takes its comments with it, erased as if each were deleted. */
  removeForPost(postId: string): Promise<void> {
    return this.comments.removeForPost(postId);
  }

  /** Keeps the blog filter true when a post moves to another blog. */
  refile(postId: string, blogId: string): Promise<void> {
    return this.comments.refile(postId, blogId);
  }

  /** Statuses only: the audit trail never quotes the visitor. */
  private record(ownerId: string, message: string, from: string | null, to: string): Promise<void> {
    return this.toolkit.recordTimeline({ ownerId, message, changes: [{ field: 'status', from, to }] });
  }

  private announce(type: string, comment: BlogComment): Promise<void> {
    const payload: CommentEventPayload = {
      commentId: comment.id,
      postId: comment.postId,
      blogId: comment.blogId,
    };
    return this.toolkit.emit(type, { ...payload });
  }
}
