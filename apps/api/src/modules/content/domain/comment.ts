/**
 * Content · domain/comment.ts
 * A visitor's comment, the policy that admits it, and how it may be moderated.
 *
 * A comment is PLAIN TEXT. It is stored as typed, minus characters that carry
 * no meaning and exist to deceive, and escaped where it is rendered. Stripping
 * "tags" on the way in instead would mangle an honest `a < b` and still leave
 * the rendering side having to escape.
 * Layer: domain (pure).
 */

import { COMMENT_LIMITS } from '../contracts/comments';
import { ContentInvariantError } from './content';
import type { SpamVerdict } from './spam-score';

/**
 * `pending` is the one waiting for a moderator, which the admin calls
 * "Not approved"; `published` is "Approved".
 */
export type CommentStatus = 'pending' | 'published' | 'spam' | 'removed';
export type CommentPolicy = 'disabled' | 'moderated' | 'open';

export interface BlogComment {
  readonly id: string;
  readonly postId: string;
  readonly blogId: string;
  readonly authorName: string;
  readonly authorEmail: string;
  readonly body: string;
  readonly status: CommentStatus;
  readonly ipHash: string | null;
  readonly userAgent: string | null;
  /** What the automatic check found; null when it did not run. */
  readonly spam: SpamVerdict | null;
  readonly createdAt: Date;
  readonly publishedAt: Date | null;
  readonly version: number;
}

/**
 * A stored policy, read safely.
 *
 * The column has said `closed` since it was created and the agreed word is
 * `disabled`. Both mean no comments, and so does anything unrecognised: a typo
 * must never open a public write surface.
 */
export function readCommentPolicy(stored: unknown): CommentPolicy {
  return stored === 'moderated' || stored === 'open' ? stored : 'disabled';
}

export function statusOnArrival(policy: Exclude<CommentPolicy, 'disabled'>): CommentStatus {
  return policy === 'open' ? 'published' : 'pending';
}

export const COMMENT_ACTIONS = ['approve', 'spam', 'not_spam', 'delete'] as const;
export type CommentAction = (typeof COMMENT_ACTIONS)[number];

export function isCommentAction(value: unknown): value is CommentAction {
  return (COMMENT_ACTIONS as readonly unknown[]).includes(value);
}

/**
 * Where an action takes a comment.
 *
 * `not_spam` puts a comment where it would have arrived: published on an open
 * blog, waiting for approval on any other, so clearing the spam flag never
 * makes something public that nobody reviewed. On a comment that is not spam it
 * changes nothing.
 */
export function statusAfter(
  action: CommentAction,
  current: CommentStatus,
  policy: CommentPolicy,
): CommentStatus {
  if (current === 'removed') return 'removed';
  switch (action) {
    case 'approve':
      return 'published';
    case 'spam':
      return 'spam';
    case 'not_spam':
      if (current !== 'spam') return current;
      return policy === 'open' ? 'published' : 'pending';
    case 'delete':
      return 'removed';
  }
}

/** The comment after an action; the SAME object when nothing changes. */
export function moderated(
  comment: BlogComment,
  action: CommentAction,
  policy: CommentPolicy,
  now: Date,
): BlogComment {
  const status = statusAfter(action, comment.status, policy);
  if (status === comment.status) return comment;
  const next = {
    ...comment,
    status,
    publishedAt: status === 'published' ? now : null,
    version: comment.version + 1,
  };
  /**
   * Deleting is permanent, so what identified the visitor goes with it. The
   * row stays as a tombstone because the audit trail refers to its id.
   */
  return status === 'removed'
    ? { ...next, authorName: '', authorEmail: '', body: '', ipHash: null, userAgent: null }
    : next;
}

/**
 * Removes control characters and bidirectional overrides.
 *
 * An override makes text read differently from what it says, which is how a
 * name is made to look like the shop's own. Newlines and tabs survive.
 */
export function cleanCommentText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
}

export function assertCommentValid(comment: BlogComment): void {
  const check = (field: 'authorName' | 'authorEmail' | 'body', value: string) => {
    if (value === '') throw new ContentInvariantError(field, 'is required');
    if (value.length > COMMENT_LIMITS[field]) {
      throw new ContentInvariantError(field, `must be at most ${COMMENT_LIMITS[field]} characters`);
    }
  };
  check('authorName', comment.authorName);
  check('authorEmail', comment.authorEmail);
  check('body', comment.body);
}
