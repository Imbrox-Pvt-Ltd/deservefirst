/**
 * Content · api/comment.controller.ts
 * Moderating blog comments.
 *
 * The list, its filters and its paging are `GET /content/comments`, served by
 * the generic read surface from `blogCommentResource`. These are the actions,
 * and the two reads that surface cannot express: one comment with its post and
 * its history, and the titles of the posts a page of comments belongs to.
 * Layer: api.
 */

import { controller, type ModuleController } from '../../../core/http/controller';
import { listViewRoutes, viewListOf, type SqlListViews } from '../../../core/list-views';
import { blogCommentResource } from '../contracts/comments';
import type {
  CommentHistoryEntry,
  CommentService,
  CommentSubject,
} from '../application/comment-service';
import { ContentInvariantError, SPAM_THRESHOLD } from '../domain';
import { COMMENT_ACTIONS, isCommentAction, type BlogComment, type CommentAction } from '../domain/comment';

export interface CommentServices {
  readonly comments: CommentService;
  readonly context: {
    subjects(postIds: readonly string[]): Promise<readonly CommentSubject[]>;
    history(commentId: string): Promise<readonly CommentHistoryEntry[]>;
  };
  readonly storefrontUrlFor?: (storeId: string, path: string) => Promise<string | null>;
  readonly listViews: SqlListViews;
}

const toDto = (comment: BlogComment) => ({
  id: comment.id,
  postId: comment.postId,
  blogId: comment.blogId,
  authorName: comment.authorName,
  authorEmail: comment.authorEmail,
  body: comment.body,
  status: comment.status,
  createdAt: comment.createdAt.toISOString(),
  publishedAt: comment.publishedAt?.toISOString() ?? null,
  version: comment.version,
});

/** Optional: a script approving by id has no screen to be stale. */
function expectedVersion(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const version = Number(raw);
  if (!Number.isInteger(version)) throw new ContentInvariantError('version', 'must be a whole number');
  return version;
}

/**
 * Deciding what readers see is publishing, whoever wrote it: somebody trusted to
 * write drafts does not thereby decide which comments appear.
 */
export function commentController(services: CommentServices): ModuleController {
  const act = (path: string, action: CommentAction) => ({
    method: 'POST' as const,
    path: `/comments/:id/${path}`,
    permission: 'content.publish',
    handle: async (request: {
      params: Readonly<Record<string, string>>;
      body: Readonly<Record<string, unknown>>;
    }) =>
      toDto(
        await services.comments.moderate(
          request.params.id!,
          action,
          expectedVersion(request.body?.version),
        ),
      ),
  });

  const list = viewListOf('comments', blogCommentResource);

  return controller('content', [
    ...listViewRoutes({ path: 'comments', permission: 'content.read', entity: 'BlogComment', views: services.listViews, list: () => list }),
    {
      method: 'GET',
      path: '/comments/:id/detail',
      permission: 'content.read',
      handle: async (request) => {
        const comment = await services.comments.get(request.params.id!);
        const [subject] = await services.context.subjects([comment.postId]);
        return {
          ...toDto(comment),
          userAgent: comment.userAgent,
          spam: comment.spam ? { ...comment.spam, threshold: SPAM_THRESHOLD } : null,
          postTitle: subject?.postTitle ?? null,
          blogTitle: subject?.blogTitle ?? null,
          postUrl:
            subject?.path && services.storefrontUrlFor
              ? await services.storefrontUrlFor(request.storeId as string, subject.path)
              : null,
          history: await services.context.history(comment.id),
        };
      },
    },
    {
      method: 'GET',
      path: '/comment-posts',
      permission: 'content.read',
      handle: async (request) =>
        services.context.subjects(
          (request.query.get('ids') ?? '')
            .split(',')
            .map((id) => id.trim())
            .filter((id) => id !== '')
            .slice(0, 100),
        ),
    },
    {
      method: 'POST',
      path: '/comments/bulk',
      permission: 'content.publish',
      handle: async (request) => {
        const { action, ids } = request.body;
        if (!isCommentAction(action)) {
          throw new ContentInvariantError('action', `must be one of ${COMMENT_ACTIONS.join(', ')}`);
        }
        if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
          throw new ContentInvariantError('ids', 'must be a list of comment ids');
        }
        return services.comments.moderateMany(ids as string[], action);
      },
    },
    act('approve', 'approve'),
    act('spam', 'spam'),
    act('not_spam', 'not_spam'),
    {
      method: 'DELETE',
      path: '/comments/:id',
      permission: 'content.publish',
      handle: async (request) => {
        const removed = await services.comments.moderate(
          request.params.id!,
          'delete',
          expectedVersion(request.query.get('version')),
        );
        return { id: removed.id, status: removed.status };
      },
    },
  ]);
}
