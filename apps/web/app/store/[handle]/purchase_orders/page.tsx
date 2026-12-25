/**
 * Web · app/store/[handle]/purchase_orders/page.tsx
 * Purchase orders. The underscore in the path is the reference admin's own URL
 * convention, kept deliberately; our API segments stay kebab-cased.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { withMerchantDates } from '../../../format-merchant-date';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch } from '../../../../lib/api';
import { readerLocale } from '../../../../lib/reader-locale';
import { listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'reference', label: 'purchaseOrders.column.reference', defaultVisible: true },
  { field: 'supplierName', label: 'purchaseOrders.column.supplier', defaultVisible: true },
  { field: 'status', label: 'purchaseOrders.column.status', defaultVisible: true },
  { field: 'expectedAt', label: 'purchaseOrders.column.expected', defaultVisible: true },
  { field: 'lineCount', label: 'purchaseOrders.column.items', defaultVisible: true },
];

/**
 * How far along an order is. `ordered` and `partial` are the two a buyer
 * chases; the rest are history, which is exactly why a facet beats a tab.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'purchaseOrders.filters.status',
    /**
     * The chips and the status column resolve the SAME keys (**B82-029**).
     *
     * `receiving.status.*` already existed for the badge — this list and
     * transfers share one vocabulary because a `bon de commande` and a
     * `transfert` are both masculine. Nothing new was written for the five
     * options; the route was simply saying the words twice, once in English.
     */
    options: [
      { label: 'receiving.status.draft', value: 'draft' },
      { label: 'receiving.status.ordered', value: 'ordered' },
      { label: 'receiving.status.partial', value: 'partial' },
      { label: 'receiving.status.received', value: 'received' },
      { label: 'receiving.status.cancelled', value: 'cancelled' },
    ],
  },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'PurchaseOrder', name: 'purchaseOrders.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'open', entity: 'PurchaseOrder', name: 'purchaseOrders.views.open', query: 'status:ordered', sort: null, columns: [], shared: true, position: 1 },
  // Two tabs that name a status reuse the status word — "Partially received"
  // and `receiving.status.partial` are one phrase said twice.
  { id: 'partial', entity: 'PurchaseOrder', name: 'receiving.status.partial', query: 'status:partial', sort: null, columns: [], shared: true, position: 2 },
  { id: 'closed', entity: 'PurchaseOrder', name: 'receiving.status.received', query: 'status:received', sort: null, columns: [], shared: true, position: 3 },
];

export default adminScreen('/store/:handle/purchase_orders', async function PurchaseOrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);
  const locale = await readerLocale();

  try {
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/inventory/purchase-orders', query),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list.
    const facets = await facetsFor('/inventory/purchase-orders');

    const connection = {
      // `EntityList` prints a date as the wire wrote it. The route is what
      // knows the reader's locale, so the expected day is formatted here.
      nodes: withMerchantDates(
        response.data as ({ id: string } & Record<string, unknown>)[],
        'expectedAt',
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
        title="nav.store.purchaseOrders"
        handle={handle}
        urlSegment="purchase_orders"
        resourceName={{ singular: 'purchaseOrders.singular', plural: 'purchaseOrders.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        createLabel="purchaseOrders.add"
        statusNamespaces={{ status: 'receiving.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.purchaseOrders"
        title="error.load"
        resource="error.resource.purchaseOrders"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
