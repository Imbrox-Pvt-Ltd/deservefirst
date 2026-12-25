/**
 * Web · app/store/[handle]/pages/page.tsx
 * The store's pages.
 * Layer: web.
 */

import type { SavedView } from '@deservefirst/contracts';

import { ContentIndex, type ContentRow } from '../../../../components/content/ContentIndex';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch, withTotal } from '../../../../lib/api';
import { CONTENT_ORDER } from '../../../../lib/content-admin';
import { contentRights } from '../../../../lib/content-admin-read';
import { editableFields, fieldListOf } from '../../../../lib/field-lists-read';
import { keepOpen } from '../../../../lib/keep-open';
import { storeClock } from '../../../../lib/store-clock';
import { ownViews, viewActions } from '../../../../lib/saved-views';
import { listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'title', label: 'pages.column.title', defaultVisible: true, sortable: true },
  { field: 'status', label: 'pages.column.status', defaultVisible: true, sortable: true },
  /** What tells two pages called "About" apart, and what every search decision turns on. */
  { field: 'handle', label: 'pages.column.url', defaultVisible: true },
  { field: 'updatedAt', label: 'cms.column.updated', defaultVisible: true, sortable: true },
];

const FILTERS = [
  {
    field: 'status',
    label: 'pages.filters.status',
    options: [
      { label: 'page.visibility.visible', value: 'published' },
      { label: 'page.visibility.hidden', value: 'draft' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Page', name: 'pages.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'published', entity: 'Page', name: 'page.visibility.visible', query: 'status:published', sort: null, columns: [], shared: true, position: 1 },
  { id: 'draft', entity: 'Page', name: 'page.visibility.hidden', query: 'status:draft', sort: null, columns: [], shared: true, position: 2 },
];

export default adminScreen('/store/:handle/pages', keepOpen(async function PagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const views = [...VIEWS, ...(await ownViews('pages'))];
  const query = listQueryFrom(await searchParams, views, CONTENT_ORDER);

  try {
    const [response, clock, rights, list, fields] = await Promise.all([
      apiFetch<ContentRow[]>(withSearch('/content/pages', withTotal(query))),
      storeClock(),
      contentRights(),
      fieldListOf('page'),
      editableFields('page'),
    ]);

    return (
      <ContentIndex
        kind="page"
        handle={handle}
        columns={COLUMNS}
        filters={FILTERS}
        views={views}
        viewActions={viewActions('pages')}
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
        pageTitle="nav.store.pages"
        title="error.load"
        resource="error.resource.pages"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
