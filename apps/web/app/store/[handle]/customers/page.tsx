/**
 * Web · app/store/[handle]/customers/page.tsx
 * Customers. The screen is the generic EntityList driven by the resource's own
 * declared columns — there is no customers-specific list component, which is the
 * property the platform claims and this file is the evidence for.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';

/** Declared on the resource; mirrored here until the registry serves them. */
const COLUMNS = [
  { field: 'firstName', label: 'customers.column.name', defaultVisible: true },
  { field: 'emailConsent', label: 'customers.column.consent', defaultVisible: true },
  { field: 'ordersCount', label: 'customers.column.orders', defaultVisible: true },
  { field: 'totalSpent', label: 'customers.column.spent', defaultVisible: true },
  { field: 'state', label: 'customers.column.status', defaultVisible: true },
];

/**
 * The facets the resource declares filterable, with the values it declares.
 *
 * Mirrored here for the same reason the columns above are, and kept to fields
 * the resource actually marks `filterable` — a chooser for anything else would
 * now produce a named 422 rather than an empty list (B17-010), which is a
 * better failure but still a failure a merchant should never reach.
 */
const FILTERS = [
  {
    field: 'state',
    label: 'customers.column.status',
    options: [
      { label: 'customers.status.active', value: 'active' },
      { label: 'customers.status.invited', value: 'invited' },
      { label: 'customers.status.declined', value: 'declined' },
      { label: 'customers.status.disabled', value: 'disabled' },
    ],
  },
  {
    field: 'emailConsent',
    label: 'customers.column.consent',
    options: [
      { label: 'customers.consent.subscribed', value: 'subscribed' },
      { label: 'customers.consent.notSubscribed', value: 'not-subscribed' },
      { label: 'customers.consent.pending', value: 'pending' },
      { label: 'customers.consent.unknown', value: 'unknown' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Customer', name: 'customers.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'subscribed', entity: 'Customer', name: 'customers.views.subscribed', query: 'emailConsent:subscribed', sort: null, columns: [], shared: true, position: 1 },
  { id: 'active', entity: 'Customer', name: 'customers.views.active', query: 'state:active', sort: null, columns: [], shared: true, position: 2 },
];

export default adminScreen('/store/:handle/customers', async function CustomersPage({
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
      withSearch('/customers/customers', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list — `facetsFor` returns {} and the declared
    // options stand in.
    const facets = await facetsFor('/customers/customers');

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
        title="customers.title"
        handle={handle}
        urlSegment="customers"
        resourceName={{ singular: 'customers.singular', plural: 'customers.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="customers.add"
        statusNamespaces={{ state: 'customers.status', emailConsent: 'customers.consent' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.customers"
        title="error.load"
        resource="error.resource.customers"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
