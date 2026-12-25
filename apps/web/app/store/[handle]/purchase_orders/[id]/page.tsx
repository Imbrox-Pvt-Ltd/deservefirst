/**
 * Web · app/store/[handle]/purchase_orders/[id]/page.tsx
 * One purchase order: place it, receive against it, cancel it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import { ReceivingDetail } from '../../../../../components/ReceivingDetail';
import { formatMerchantDate } from '../../../../format-merchant-date';
import { adminScreen } from '../../../../../lib/admin-screen';
import { keepOpen } from '../../../../../lib/keep-open';
import { purchaseOrderLines } from '../../../../../lib/receiving';
import { apiFetch, isNotFound, refusal, withSearch } from '../../../../../lib/api';
import { readerLocale } from '../../../../../lib/reader-locale';
import type { LocationDto, PurchaseOrderDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/purchase_orders/:id', keepOpen(async function PurchaseOrderPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;
  const locale = await readerLocale();

  try {
    const [order, locations, products] = await Promise.all([
      apiFetch<PurchaseOrderDto>(`/inventory/purchase-orders/${id}/detail`),
      apiFetch<LocationDto[]>('/inventory/locations/active'),
      // Selectable products for the draft line editor. Capped deliberately: a
      // select is the wrong control past a few hundred, and pretending
      // otherwise would ship a screen that degrades silently as a catalogue
      // grows.
      apiFetch<{ id: string; title: string }[]>(
        withSearch('/catalog/products', new URLSearchParams({ limit: '250' })),
      ),
    ]);

    const destination = locations.data.find(
      (location) => location.id === order.data.destinationLocationId,
    );

    return (
      <ReceivingDetail
        kind="purchase-order"
        handle={handle}
        id={order.data.id}
        reference={order.data.reference}
        status={order.data.status}
        version={order.data.version}
        lines={purchaseOrderLines(order.data)}
        locations={locations.data}
        products={products.data}
        backPath={`/store/${handle}/purchase_orders`}
        /**
         * Labels are KEYS; values are the store's own records (**B82-029**).
         *
         * `ReceivingDetail` resolves `item.label` and prints `item.value` as it
         * stands — a supplier's name and a location's name are the merchant's
         * words (**B67-003**). The one value that is NOT theirs is the
         * stand-in when no date was set, so that one is a key too.
         *
         * The date itself is the platform's, and `toLocaleDateString()` with
         * no locale wrote it in the SERVER's (`en-US`): a French seat read
         * `12/21/2026` under « Attendu le ».
         */
        summary={[
          { label: 'purchaseOrders.column.supplier', value: order.data.supplierName },
          { label: 'purchaseOrders.column.destination', value: destination?.name ?? '—' },
          {
            label: 'purchaseOrders.column.expected',
            value: order.data.expectedAt
              ? (formatMerchantDate(order.data.expectedAt, locale) ?? order.data.expectedAt)
              : 'purchaseOrders.expectedNotSet',
          },
        ]}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.purchaseOrders"
        title="error.load"
        resource="error.resource.purchaseOrder"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
