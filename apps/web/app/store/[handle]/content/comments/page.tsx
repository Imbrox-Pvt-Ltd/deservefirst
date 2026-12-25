/**
 * Web · app/store/[handle]/content/comments/page.tsx
 * Blog comments waiting for a decision, and the ones already decided.
 *
 * `?query=postId:<id>` narrows it to one post, which is how a post links here.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { CommentsList } from '../../../../../components/CommentsList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch, withTotal } from '../../../../../lib/api';
import type { CommentDto, CommentPostDto, CommentRow } from '../../../../../lib/comments';
import { keepOpen } from '../../../../../lib/keep-open';
import { storeClock } from '../../../../../lib/store-clock';
import { ownViews, viewActions } from '../../../../../lib/saved-views';
import { currentSession, listQueryFrom } from '../../../../../lib/stores';
import { formatMerchantDate } from '../../../../format-merchant-date';

const view = (id: string, name: string, query: string, position: number): SavedView => ({
  id, entity: 'BlogComment', name, query, sort: null, columns: [], shared: true, position,
});

const VIEWS: SavedView[] = [
  view('all', 'comments.views.all', '', 0),
  view('pending', 'comments.status.pending', 'status:pending', 1),
  view('published', 'comments.status.published', 'status:published', 2),
  view('spam', 'comments.status.spam', 'status:spam', 3),
];

export default adminScreen('/store/:handle/content/comments', keepOpen(async function CommentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const own = await ownViews('comments');
  const query = listQueryFrom(await searchParams, own);

  /**
   * A tab narrows whatever is already filtered. The shared helper drops the
   * tab's own filter as soon as the URL carries any other, so a moderator who
   * came from a post and chose Spam would have been shown every status.
   */
  const typed = query.get('query') ?? '';
  const tab = VIEWS.find((entry) => entry.id === query.get('savedViewId'));
  if (tab?.query && !/(^|\s)status:/.test(typed)) query.set('query', `${typed} ${tab.query}`.trim());
  const filteredPost = /(?:^|\s)postId:"?([^\s"]+)/.exec(typed)?.[1];

  try {
    const [session, clock] = await Promise.all([currentSession(), storeClock()]);
    const response = await apiFetch<CommentDto[]>(withSearch('/content/comments', withTotal(query)));

    // Losing the titles costs a column, not the queue.
    const ids = [...new Set([...response.data.map((row) => row.postId), filteredPost])].filter(Boolean);
    const posts = ids.length
      ? await apiFetch<CommentPostDto[]>(
          withSearch('/content/comment-posts', new URLSearchParams({ ids: ids.join(',') })),
        )
          .then((result) => result.data)
          .catch(() => [])
      : [];
    const titles = new Map(posts.map((post) => [post.postId, post.postTitle]));

    const connection = {
      nodes: response.data.map((row) => ({
        ...row,
        title: row.authorName,
        postTitle: titles.get(row.postId) ?? null,
        date: formatMerchantDate(row.createdAt, clock.locale, clock) ?? '',
      })),
      totalCount: response.meta.pagination?.totalCount,
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    } satisfies Connection<CommentRow>;

    return (
      <CommentsList
        handle={handle}
        connection={connection}
        posts={posts}
        views={[...VIEWS, ...own]}
        viewActions={viewActions('comments')}
        canManage={session?.permissions.includes('content.publish') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.comments"
        title="error.load"
        resource="error.resource.comments"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
