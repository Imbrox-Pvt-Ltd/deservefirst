/**
 * Web · app/store/[handle]/pages/page.tsx
 * Pages — the screen the Content section opens, matching the reference nav where
 * Metaobjects, Files, Menus and Blog posts sit beneath it.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { withMerchantDates } from '../../../format-merchant-date';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';
import { currentSession, listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'title', label: 'pages.column.title', defaultVisible: true },
  { field: 'status', label: 'pages.column.status', defaultVisible: true },
  /**
   * The address, which is what a merchant scans for when they are looking for a
   * page and the one column every SEO decision turns on. Two pages called
   * "About" are told apart by nothing else on this screen.
   */
  { field: 'handle', label: 'pages.column.url', defaultVisible: true },
  { field: 'publishedAt', label: 'pages.column.published', defaultVisible: true },
];

/**
 * Pages have one facet worth having and the resource declares it filterable.
 *
 * `templateSuffix` is filterable too and is deliberately not offered: the
 * storefront does not read it yet, so filtering by it would sort pages by a
 * value nothing acts on.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'pages.filters.status',
    options: [
      { label: 'pages.status.published', value: 'published' },
      { label: 'pages.status.draft', value: 'draft' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Page', name: 'pages.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'published', entity: 'Page', name: 'pages.views.published', query: 'status:published', sort: null, columns: [], shared: true, position: 1 },
  { id: 'draft', entity: 'Page', name: 'pages.views.draft', query: 'status:draft', sort: null, columns: [], shared: true, position: 2 },
];

export default async function PagesPage({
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
      withSearch('/content/pages', query),
    );

    /**
     * The store's own filter values (**B40-008**).
     *
     * Asked for separately, and a failure here costs the chooser rather than
     * the list — `facetsFor` returns `{}` and the screen falls back to the
     * options it declares.
     */
    const facets = await facetsFor('/content/pages');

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
        title="pages.title"
        handle={handle}
        urlSegment="pages"
        resourceName={{ singular: 'pages.singular', plural: 'pages.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="pages.add"
        statusNamespaces={{ status: 'pages.status' }}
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
}
