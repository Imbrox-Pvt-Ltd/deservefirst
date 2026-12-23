/**
 * Web · app/store/[handle]/content/articles/page.tsx
 * Blog posts. Listed rather than the blogs that hold them, because the captured
 * nav says "Blog posts" — a merchant manages posts, and the blog is a field on
 * one. See `blogResource`, which declares no screens for the same reason.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { withMerchantDates } from '../../../../format-merchant-date';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../../lib/api';
import { currentSession, listQueryFrom } from '../../../../../lib/stores';

const COLUMNS = [
  { field: 'title', label: 'articles.column.title', defaultVisible: true },
  { field: 'status', label: 'articles.filters.status', defaultVisible: true },
  { field: 'publishedAt', label: 'articles.column.published', defaultVisible: true },
];

/**
 * Whether an article is live. The resource declares it filterable, and it is
 * the only question a writer scans this list for.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'articles.filters.status',
    options: [
      { label: 'articles.status.published', value: 'published' },
      { label: 'articles.status.draft', value: 'draft' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'BlogPost', name: 'articles.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'published', entity: 'BlogPost', name: 'articles.status.published', query: 'status:published', sort: null, columns: [], shared: true, position: 1 },
  // `Drafts`, not `Draft` — a tab names the SET, so this one does not reuse the
  // status word the way the one above it does.
  { id: 'draft', entity: 'BlogPost', name: 'articles.views.draft', query: 'status:draft', sort: null, columns: [], shared: true, position: 2 },
];

export default async function BlogPostsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);
  const locale = (await currentSession())?.locale ?? 'en';

  try {
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/content/blog_posts', query),
    );

    /**
     * The store's own filter values (**B40-008**).
     *
     * Asked for separately, and a failure here costs the chooser rather than
     * the list — `facetsFor` returns `{}` and the screen falls back to the
     * options it declares.
     */
    const facets = await facetsFor('/content/blog_posts');

    const connection = {
      nodes: withMerchantDates(
        response.data as ({ id: string } & Record<string, unknown>)[],
        'publishedAt',
        locale,
      ),
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    } satisfies Connection<{ id: string } & Record<string, unknown>>;

    return (
      <EntityList
        title="articles.title"
        handle={handle}
        urlSegment="content/articles"
        resourceName={{ singular: 'articles.singular', plural: 'articles.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="articles.add"
        /**
         * Where a merchant renames or translates the blog these posts are
         * filed under (**B55-005**).
         *
         * Here rather than in the nav, deliberately: the captured nav says
         * "Blog posts" and `blogResource` declares no screens for that reason.
         * A secondary action on the posts list is how the reference reaches
         * blog management, and it adds nothing to the rail.
         */
        secondaryActions={[
          { label: 'blogs.manage', href: 'content/blogs' },
          // Nothing to moderate before the first post, so no way in either.
          ...(connection.nodes.length > 0 || query.get('query')
            ? [{ label: 'comments.manage', href: 'content/comments' }]
            : []),
        ]}
        statusNamespaces={{ status: 'articles.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.blogPosts"
        title="error.load"
        resource="error.resource.posts"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}
