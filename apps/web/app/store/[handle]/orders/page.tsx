/**
 * Web · app/store/[handle]/orders/page.tsx
 * The orders list, server-rendered from the API using the URL's own search
 * params — the same string the browser holds is the one the API receives, so a
 * shared link reproduces exactly what the sender saw (§24.3).
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { ErrorState } from '../../../../components/ErrorState';
import { OrdersList } from '../../../../components/OrdersList';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch } from '../../../../lib/api';
import type { OrderDto } from '../../../../lib/types';

/**
 * The views a merchant actually works from.
 *
 * Payment and fulfilment are separate tabs because they are separate jobs:
 * "who has not paid" is chased, "what has not shipped" is packed, and one list
 * sorted by neither is how both get missed.
 */
/**
 * The built-in views carry KEYS as names, not sentences.
 *
 * `ListScreen` runs every tab name through the translator, which returns
 * anything it does not recognise unchanged — so a view a merchant saves and
 * names themselves still renders exactly as they typed it.
 */
const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Order', name: 'orders.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
  { id: 'unfulfilled', entity: 'Order', name: 'orders.views.unfulfilled', query: 'fulfilmentStatus:unfulfilled', sort: null, columns: [], shared: true, position: 1 },
  { id: 'unpaid', entity: 'Order', name: 'orders.views.unpaid', query: 'paymentStatus:unpaid', sort: null, columns: [], shared: true, position: 2 },
  { id: 'pending', entity: 'Order', name: 'orders.views.pending', query: 'paymentStatus:pending', sort: null, columns: [], shared: true, position: 3 },
];

export default adminScreen('/store/:handle/orders', async function OrdersPage({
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
    const response = await apiFetch<OrderDto[]>(withSearch('/orders/orders', query));

    const connection: Connection<OrderDto> = {
      nodes: response.data,
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    };

    return <OrdersList handle={handle} connection={connection} views={VIEWS} />;
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.orders"
        title="error.load"
        resource="error.resource.orders"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
