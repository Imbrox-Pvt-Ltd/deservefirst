/**
 * Web · app/store/[handle]/collections/page.tsx
 * Collections. The screen is the generic EntityList driven by the resource's own
 * declared columns — there is no collections-specific list component, which is the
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
  { field: 'title', label: 'collections.column.title', defaultVisible: true },
  { field: 'type', label: 'collections.column.type', defaultVisible: true },
  { field: 'sortOrder', label: 'collections.column.sortOrder', defaultVisible: true },
];

/**
 * How a collection decides what is in it — the one question a merchant scans
 * this list for, and the resource declares it filterable.
 */
const FILTERS = [
  {
    field: 'type',
    label: 'collections.filters.type',
    // `collections.type.*` — the keys the Type column already resolves
    // (**B82-029**). The chips, the tabs and the cell now say one word.
    options: [
      { label: 'collections.type.automated', value: 'automated' },
      { label: 'collections.type.manual', value: 'manual' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Collection', name: 'collections.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'automated', entity: 'Collection', name: 'collections.type.automated', query: 'type:automated', sort: null, columns: [], shared: true, position: 1 },
  { id: 'manual', entity: 'Collection', name: 'collections.type.manual', query: 'type:manual', sort: null, columns: [], shared: true, position: 2 },
];

export default adminScreen('/store/:handle/collections', async function CollectionsPage({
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
      withSearch('/catalog/collections', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list — `facetsFor` returns {} and the declared
    // options stand in.
    const facets = await facetsFor('/catalog/collections');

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
        title="nav.store.collections"
        handle={handle}
        urlSegment="collections"
        resourceName={{ singular: 'collections.singular', plural: 'collections.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="collections.add"
        statusNamespaces={{ type: 'collections.type', sortOrder: 'collections.sortOrder' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.collections"
        title="error.load"
        resource="error.resource.collections"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
