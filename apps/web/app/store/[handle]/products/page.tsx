/**
 * Web · app/store/[handle]/products/page.tsx
 * The products list. Server-rendered from the API using the URL's own search
 * params — the same string the browser holds is the one the API receives, so a
 * shared link reproduces exactly what the sender saw (§24.3).
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { ErrorState } from '../../../../components/ErrorState';
import { ProductsList } from '../../../../components/ProductsList';
import { apiFetch, withSearch } from '../../../../lib/api';
import type { ProductDto } from '../../../../lib/types';

/** Saved views come from the toolkit's saved_views table; these are the defaults. */
/**
 * Keys, like the Orders tabs. `ListScreen` runs every tab name through the
 * translator, which returns anything it does not recognise unchanged — so a
 * view a merchant saves and names themselves still renders as they typed it.
 */
const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Product', name: 'products.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'active', entity: 'Product', name: 'products.views.active', query: 'status:active', sort: null, columns: [], shared: true, position: 1 },
  { id: 'draft', entity: 'Product', name: 'products.views.draft', query: 'status:draft', sort: null, columns: [], shared: true, position: 2 },
  { id: 'archived', entity: 'Product', name: 'products.views.archived', query: 'status:archived', sort: null, columns: [], shared: true, position: 3 },
];

/**
 * The store's filter values, or none. Which store comes from the session,
 * not from an argument — `apiFetch` carries it.
 *
 * A failure here must not take the Products page down: the list is the point
 * and the chooser is an aid, so a facets call that fails leaves a list with
 * fewer filters rather than an error page. That is the opposite of how the list
 * itself is treated a few lines below, and deliberately so.
 */
async function facetsFor(): Promise<Record<string, readonly string[]>> {
  try {
    const response = await apiFetch<Record<string, readonly string[]>>('/catalog/products/facets');
    return response.data ?? {};
  } catch {
    return {};
  }
}

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const search = await searchParams;

  // Rebuild the query string verbatim — the list engine understands it directly,
  // so no screen has to translate URL state into an API call.
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (typeof value === 'string') query.set(key, value);
    else if (Array.isArray(value) && value[0]) query.set(key, value[0]);
  }

  // A saved view supplies its own filter when the URL carries no explicit query.
  const view = VIEWS.find((entry) => entry.id === query.get('savedViewId'));
  if (view && view.query && !query.get('query')) query.set('query', view.query);

  try {
    const response = await apiFetch<ProductDto[]>(
      withSearch('/catalog/products', query),
    );

    const connection: Connection<ProductDto> = {
      nodes: response.data,
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    };

    /**
     * The filter values, asked for separately and deliberately (**B28-STD-003**).
     *
     * Not derived from `response.data`, which is one page of a filtered list —
     * that is the defect this replaces. `/facets` answers for the whole store
     * and ignores the current filter, so the chooser still offers every vendor
     * after a merchant has picked one.
     *
     * A second round trip, and worth it: the alternative is a chooser that
     * silently loses options as it is used.
     */
    const facets = await facetsFor();

    return <ProductsList handle={handle} connection={connection} facets={facets} views={VIEWS} />;
  } catch (error) {
    return (
      <ErrorState
        pageTitle="Products"
        title="Could not load products"
        message={error instanceof Error ? error.message : 'Unknown error'}
        hint="Is the API running? pnpm --filter @deservefirst/api start"
      />
    );
  }
}
