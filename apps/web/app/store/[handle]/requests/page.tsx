/**
 * Web · app/store/[handle]/requests/page.tsx
 * Requests for quote — the Phase-1 commerce surface (ADR 0001 D10). Same generic
 * EntityList as products, collections and customers; the fourth entity added no
 * list code at all.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';

const COLUMNS = [
  { field: 'reference', label: 'Request', defaultVisible: true },
  { field: 'contactName', label: 'Customer', defaultVisible: true },
  { field: 'status', label: 'Status', defaultVisible: true },
  { field: 'lineCount', label: 'Items', defaultVisible: true },
  { field: 'subtotal', label: 'Subtotal', defaultVisible: true },
];

/** The queue a merchant actually works from, in the order they work it. */
/**
 * The whole quote path, as the resource declares it. The saved views cover the
 * two states a merchant lives in; the facet is for the other five, which are
 * the ones somebody goes looking for rather than watches.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'Status',
    options: [
      { label: 'Draft', value: 'draft' },
      { label: 'Submitted', value: 'submitted' },
      { label: 'Quoted', value: 'quoted' },
      { label: 'Accepted', value: 'accepted' },
      { label: 'Declined', value: 'declined' },
      { label: 'Expired', value: 'expired' },
      { label: 'Cancelled', value: 'cancelled' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Request', name: 'All', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'to-quote', entity: 'Request', name: 'To quote', query: 'status:submitted', sort: null, columns: [], shared: true, position: 1 },
  { id: 'awaiting', entity: 'Request', name: 'Awaiting reply', query: 'status:quoted', sort: null, columns: [], shared: true, position: 2 },
  { id: 'accepted', entity: 'Request', name: 'Accepted', query: 'status:accepted', sort: null, columns: [], shared: true, position: 3 },
];

export default async function RequestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const search = await searchParams;

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (typeof value === 'string') query.set(key, value);
    else if (Array.isArray(value) && value[0]) query.set(key, value[0]);
  }

  const view = VIEWS.find((entry) => entry.id === query.get('savedViewId'));
  if (view && view.query && !query.get('query')) query.set('query', view.query);

  try {
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/orders/requests', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list — `facetsFor` returns {} and the declared
    // options stand in.
    const facets = await facetsFor('/orders/requests');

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
        title="nav.store.requests"
        handle={handle}
        urlSegment="requests"
        resourceName={{ singular: 'request', plural: 'requests' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="Create request"
        statusNamespaces={{ status: 'request.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.requests"
        title="error.load"
        resource="error.resource.requests"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}
