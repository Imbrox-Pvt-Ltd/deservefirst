/**
 * Web · app/store/[handle]/customers/segments/page.tsx
 * Segments — saved questions about customers, not saved lists of them.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../../lib/api';
import { listQueryFrom } from '../../../../../lib/stores';

const COLUMNS = [
  { field: 'name', label: 'segments.column.name', defaultVisible: true },
  { field: 'match', label: 'segments.column.match', defaultVisible: true },
];

/**
 * Whether every condition has to hold, or any one of them. The difference
 * between a segment that means "VIP in France" and one that means "VIP or in
 * France" — and the thing somebody checks when a segment returns a surprise.
 */
const FILTERS = [
  {
    field: 'match',
    label: 'segments.filters.match',
    // `segments.match.*` — the keys the Correspondances column already
    // resolves. The chip said « Toutes les conditions » beside a cell
    // reading `all` (**B82-019** shape, one list later).
    options: [
      { label: 'segments.match.all', value: 'all' },
      { label: 'segments.match.any', value: 'any' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Segment', name: 'segments.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
];

export default adminScreen('/store/:handle/customers/segments', async function SegmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);

  try {
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/customers/segments', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list.
    const facets = await facetsFor('/customers/segments');

    const connection = {
      nodes: response.data as ({ id: string } & Record<string, unknown>)[],
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    } satisfies Connection<{ id: string } & Record<string, unknown>>;

    return (
      <EntityList
        title="nav.store.segments"
        handle={handle}
        urlSegment="customers/segments"
        resourceName={{ singular: 'segments.singular', plural: 'segments.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="segments.add"
        statusNamespaces={{ match: 'segments.match' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.segments"
        title="error.load"
        resource="error.resource.segments"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
