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
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';

/**
 * The columns, as KEYS (**B82-029**).
 *
 * `EntityList` has resolved `column.label` through the translator since it was
 * written, so these were English on a French seat for one reason only: the
 * route handed it English. `orders.column.customer` is reused rather than
 * duplicated — a request's contact is the customer, and the orders module owns
 * both.
 */
const COLUMNS = [
  { field: 'reference', label: 'requests.column.reference', defaultVisible: true },
  { field: 'contactName', label: 'orders.column.customer', defaultVisible: true },
  { field: 'status', label: 'requests.column.status', defaultVisible: true },
  { field: 'lineCount', label: 'requests.column.items', defaultVisible: true },
  { field: 'subtotal', label: 'requests.column.subtotal', defaultVisible: true },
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
    label: 'requests.filters.status',
    /**
     * The chips resolve the SAME keys the status column resolves.
     *
     * Which is the whole point: before this the badge said « Refusée » and the
     * chip beside it said `Declined`, because **B82-019** keyed the cell and
     * the options stayed literals in this array two screens' worth of code
     * away.
     */
    options: [
      { label: 'requests.status.draft', value: 'draft' },
      { label: 'requests.status.submitted', value: 'submitted' },
      { label: 'requests.status.quoted', value: 'quoted' },
      { label: 'requests.status.accepted', value: 'accepted' },
      { label: 'requests.status.declined', value: 'declined' },
      { label: 'requests.status.expired', value: 'expired' },
      { label: 'requests.status.cancelled', value: 'cancelled' },
    ],
  },
];

/**
 * `name` is a KEY for a built-in view and a merchant's own words for one they
 * saved — `ListScreen` runs `t(view.name)` and `t()` returns what it does not
 * recognise, which is what lets both travel through the same field.
 *
 * `accepted` reuses the status word rather than growing a `views.accepted`
 * beside it: the tab and the badge say the same thing.
 */
const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Request', name: 'requests.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'to-quote', entity: 'Request', name: 'requests.views.toQuote', query: 'status:submitted', sort: null, columns: [], shared: true, position: 1 },
  { id: 'awaiting', entity: 'Request', name: 'requests.views.awaitingReply', query: 'status:quoted', sort: null, columns: [], shared: true, position: 2 },
  { id: 'accepted', entity: 'Request', name: 'requests.status.accepted', query: 'status:accepted', sort: null, columns: [], shared: true, position: 3 },
];

export default adminScreen('/store/:handle/requests', async function RequestsPage({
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
        resourceName={{ singular: 'requests.singular', plural: 'requests.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="requests.add"
        /**
         * `requests.status`, not `request.status` (**B82-032**).
         *
         * The singular namespace is the orders module's REFUSAL vocabulary:
         * lowercase fragments written to be interpolated into « Une demande
         * {status} ne peut pas être modifiée. » Pointing a badge at them made
         * this the one list in the admin whose pills were lower case.
         */
        statusNamespaces={{ status: 'requests.status' }}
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
});
