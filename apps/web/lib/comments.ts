/**
 * Web · lib/comments.ts
 * The shapes the comment screens read, and the one place a status gets its tone.
 * Layer: web.
 */

export type CommentStatus = 'pending' | 'published' | 'spam' | 'removed';
export type CommentAction = 'approve' | 'spam' | 'not_spam' | 'delete';

export interface CommentDto {
  readonly id: string;
  readonly postId: string;
  readonly blogId: string;
  readonly authorName: string;
  readonly authorEmail: string;
  readonly body: string;
  readonly status: CommentStatus;
  readonly createdAt: string;
}

/** What the list draws: a comment, its post's title and its date as words. */
export interface CommentRow extends CommentDto {
  /** Read by the list template to name the row's checkbox. */
  readonly title: string;
  readonly postTitle: string | null;
  readonly date: string;
}

export interface CommentDetailDto extends CommentDto {
  readonly version: number;
  readonly userAgent: string | null;
  /** What the automatic check found; null when it did not run. */
  readonly spam: {
    readonly spam: boolean;
    readonly score: number;
    readonly threshold: number;
    readonly reasons: readonly { readonly rule: string; readonly points: number; readonly count: number }[];
  } | null;
  readonly postTitle: string | null;
  readonly blogTitle: string | null;
  readonly postUrl: string | null;
  readonly history: readonly {
    readonly id: string;
    readonly at: string;
    readonly from: CommentStatus | null;
    readonly to: CommentStatus | null;
  }[];
}

export interface CommentPostDto {
  readonly postId: string;
  readonly postTitle: string;
}

export const COMMENT_TONE: Record<CommentStatus, 'success' | 'attention' | 'warning' | undefined> = {
  pending: 'attention',
  published: 'success',
  spam: 'warning',
  removed: undefined,
};
