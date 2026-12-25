/**
 * Web · app/store/[handle]/content/articles/page.tsx
 * Blog posts. Listed rather than the blogs that hold them, because the captured
 * nav says "Blog posts" — a merchant manages posts, and the blog is a field on
 * one. See `blogResource`, which declares no screens for the same reason.
 * Layer: web.
 */

import type { SavedView } from '@deservefirst/contracts';

import { ContentIndex, type ContentRow } from '../../../../../components/content/ContentIndex';
import type { DeclaredFilter } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch, withTotal } from '../../../../../lib/api';
import { CONTENT_ORDER } from '../../../../../lib/content-admin';
import { allBlogs, contentRights, frequentTags } from '../../../../../lib/content-admin-read';
import { editableFields, fieldListOf } from '../../../../../lib/field-lists-read';
import { keepOpen } from '../../../../../lib/keep-open';
import { storeClock } from '../../../../../lib/store-clock';
import { ownViews, viewActions } from '../../../../../lib/saved-views';
import { listQueryFrom } from '../../../../../lib/stores';

const COLUMNS = [
  { field: 'image', label: 'cms.column.image', defaultVisible: true, unlabelled: true },
  { field: 'title', label: 'articles.column.title', defaultVisible: true, sortable: true },
  { field: 'status', label: 'articles.filters.status', defaultVisible: true },
  { field: 'authorName', label: 'cms.author.label', defaultVisible: true },
  { field: 'blogId', label: 'cms.blog.label', defaultVisible: true },
  { field: 'updatedAt', label: 'cms.column.updated', defaultVisible: true, sortable: true },
  { field: 'publishedAt', label: 'articles.column.published', defaultVisible: true },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'BlogPost', name: 'articles.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'visible', entity: 'BlogPost', name: 'articles.visibility.visible', query: 'visibility:visible', sort: null, columns: [], shared: true, position: 1 },
  { id: 'hidden', entity: 'BlogPost', name: 'articles.visibility.hidden', query: 'visibility:hidden', sort: null, columns: [], shared: true, position: 2 },
];

export default adminScreen('/store/:handle/content/articles', keepOpen(async function BlogPostsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const views = [...VIEWS, ...(await ownViews('posts'))];
  const query = listQueryFrom(await searchParams, views, CONTENT_ORDER);

  try {
    const [response, facets, blogs, tags, clock, rights, list, fields] = await Promise.all([
      apiFetch<ContentRow[]>(withSearch('/content/blog_posts', withTotal(query))),
      facetsFor('/content/blog_posts'),
      allBlogs(), frequentTags(), storeClock(), contentRights(),
      fieldListOf('article'), editableFields('article'),
    ]);
    const plain = (values: readonly string[] = []) => values.map((value) => ({ value, label: value }));
    const filters: DeclaredFilter[] = [
      {
        field: 'visibility',
        label: 'articles.filters.status',
        options: [
          { label: 'articles.visibility.visible', value: 'visible' },
          { label: 'articles.visibility.hidden', value: 'hidden' },
          { label: 'cms.visibility.scheduled', value: 'scheduled' },
        ],
      },
      { field: 'tag', label: 'cms.tags.one', options: plain([...tags].sort((a, b) => a.localeCompare(b))) },
      {
        field: 'blogId',
        label: 'cms.blog.label',
        options: blogs.map((blog) => ({ value: blog.id, label: blog.title })),
      },
      { field: 'author', label: 'cms.author.label', options: plain(facets.author) },
    ];

    return (
      <ContentIndex
        kind="post"
        handle={handle}
        columns={COLUMNS}
        filters={filters}
        views={views}
        viewActions={viewActions('posts')}
        blogs={blogs}
        tags={tags}
        clock={clock}
        now={Date.now()}
        rights={rights}
        list={list}
        fields={fields}
        connection={{
          nodes: response.data,
          totalCount: response.meta.pagination?.totalCount,
          pageInfo: response.meta.pagination ?? {
            hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null,
          },
        }}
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
}));
