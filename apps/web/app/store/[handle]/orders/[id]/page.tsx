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
import { apiFetch } from '../../../../../lib/api';
import type { OrderDto } from '../../../../../lib/types';

export default async function OrderDetailPage({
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

  return <OrderDetail handle={handle} order={order} />;
}
