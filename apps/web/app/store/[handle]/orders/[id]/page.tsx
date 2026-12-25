/**
 * Web · app/store/[handle]/orders/[id]/page.tsx
 * One order.
 *
 * The manifest has declared this route since orders were added; there was no
 * page behind it, so every row in the orders list led nowhere.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { OrderDetail } from '../../../../../components/OrderDetail';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch } from '../../../../../lib/api';
import type { OrderDto, OrderLineDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/orders/:id', async function OrderDetailPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  let order: OrderDto | null = null;
  try {
    const response = await apiFetch<OrderDto>(`/orders/orders/${encodeURIComponent(id)}`);
    order = response.data;
  } catch {
    // A reference somebody typed, or an order from another store. Either way
    // this is "no such order" rather than an error worth explaining.
    notFound();
  }

  if (!order) notFound();

  /**
   * A second read, because order lines are not part of the order resource.
   *
   * Failing softly: an order whose lines cannot be read is still an order worth
   * showing, and the screen says the list is unavailable rather than replacing
   * the whole page with an error.
   */
  let lines: readonly OrderLineDto[] | null = null;
  try {
    const response = await apiFetch<{ lines: readonly OrderLineDto[] }>(
      `/orders/orders/${encodeURIComponent(id)}/lines`,
    );
    lines = response.data.lines;
  } catch {
    lines = null;
  }

  return <OrderDetail handle={handle} order={order} lines={lines} />;
});
