/**
 * Web · app/store/[handle]/customers/segments/page.tsx
 * Segments — saved questions about customers, not saved lists of them.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { apiFetch, facetsFor, withSearch } from '../../../../../lib/api';
import { listQueryFrom } from '../../../../../lib/stores';

const COLUMNS = [
  { field: 'name', label: 'Segment', defaultVisible: true },
  { field: 'match', label: 'Matches', defaultVisible: true },
];

/**
 * Whether every condition has to hold, or any one of them. The difference
 * between a segment that means "VIP in France" and one that means "VIP or in
 * France" — and the thing somebody checks when a segment returns a surprise.
 */
const FILTERS = [
  {
    field: 'match',
    label: 'Condition match',
    options: [
      { label: 'All conditions', value: 'all' },
      { label: 'Any condition', value: 'any' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Segment', name: 'All', query: '', sort: null, columns: [], shared: true, position: 0 },
];

export default async function SegmentsPage({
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
        title="Segments"
        handle={handle}
        urlSegment="customers/segments"
        resourceName={{ singular: 'segment', plural: 'segments' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="Create segment"
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.segments"
        title="error.load"
        resource="error.resource.segments"
        message={error instanceof Error ? error.message : 'error.unknown'}
        hint="error.hint.temporary"
      />
    );
  }
}
