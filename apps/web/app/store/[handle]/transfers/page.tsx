/**
 * Web · app/store/[handle]/transfers/page.tsx
 * Stock moving between locations.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';
import { listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'reference', label: 'transfers.column.reference', defaultVisible: true },
  { field: 'status', label: 'transfers.column.status', defaultVisible: true },
  { field: 'lineCount', label: 'transfers.column.items', defaultVisible: true },
];

/**
 * Where a transfer has got to, as the resource declares it. The one question
 * somebody opens this list to answer.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'transfers.filters.status',
    // The same `receiving.status.*` the badge column resolves — and the same
    // keys the purchase-order chooser uses, because the two halves of receiving
    // share one vocabulary (**B82-029**).
    options: [
      { label: 'receiving.status.draft', value: 'draft' },
      { label: 'receiving.status.inTransit', value: 'in-transit' },
      { label: 'receiving.status.received', value: 'received' },
      { label: 'receiving.status.cancelled', value: 'cancelled' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Transfer', name: 'transfers.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'transit', entity: 'Transfer', name: 'receiving.status.inTransit', query: 'status:in-transit', sort: null, columns: [], shared: true, position: 1 },
  { id: 'received', entity: 'Transfer', name: 'receiving.status.received', query: 'status:received', sort: null, columns: [], shared: true, position: 2 },
];

export default adminScreen('/store/:handle/transfers', async function TransfersPage({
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
      withSearch('/inventory/transfers', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list — `facetsFor` returns {} and the declared
    // options stand in.
    const facets = await facetsFor('/inventory/transfers');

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
        title="nav.store.transfers"
        handle={handle}
        urlSegment="transfers"
        resourceName={{ singular: 'transfers.singular', plural: 'transfers.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="transfers.add"
        statusNamespaces={{ status: 'receiving.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.transfers"
        title="error.load"
        resource="error.resource.transfers"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
