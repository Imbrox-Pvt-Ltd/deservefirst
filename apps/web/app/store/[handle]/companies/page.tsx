/**
 * Web · app/store/[handle]/companies/page.tsx
 * Companies.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';
import { listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'name', label: 'companies.column.name', defaultVisible: true },
  { field: 'status', label: 'companies.column.status', defaultVisible: true },
  { field: 'locationCount', label: 'companies.column.locations', defaultVisible: true },
  { field: 'contactCount', label: 'companies.column.contacts', defaultVisible: true },
];

/**
 * Whether a trading account is open. `on-hold` is the one somebody comes to
 * this list looking for — the accounts that need a decision.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'companies.filters.status',
    // `companies.status.*` — the keys the Status column already resolves. The
    // chip said `On hold` beside a badge reading « En attente » (**B82-029**).
    options: [
      { label: 'companies.status.active', value: 'active' },
      { label: 'companies.status.onHold', value: 'on-hold' },
      { label: 'companies.status.closed', value: 'closed' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Company', name: 'companies.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
];

export default adminScreen('/store/:handle/companies', async function CompaniesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);

  try {
    const response = await apiFetch<Record<string, unknown>[]>(withSearch('/customers/companies', query));

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list.
    const facets = await facetsFor('/customers/companies');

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
        title="nav.store.companies"
        handle={handle}
        urlSegment="companies"
        resourceName={{ singular: 'companies.singular', plural: 'companies.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="companies.add"
        statusNamespaces={{ status: 'companies.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.companies"
        title="error.load"
        resource="error.resource.companies"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
