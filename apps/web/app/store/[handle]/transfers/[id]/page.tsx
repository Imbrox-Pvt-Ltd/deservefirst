/**
 * Web · app/store/[handle]/transfers/[id]/page.tsx
 * One transfer: ship it, receive it, cancel it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import { ReceivingDetail } from '../../../../../components/ReceivingDetail';
import { adminScreen } from '../../../../../lib/admin-screen';
import { keepOpen } from '../../../../../lib/keep-open';
import { transferLines } from '../../../../../lib/receiving';
import { apiFetch, isNotFound, refusal, withSearch } from '../../../../../lib/api';
import type { LocationDto, TransferDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/transfers/:id', keepOpen(async function TransferPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const [transfer, locations, products] = await Promise.all([
      apiFetch<TransferDto>(`/inventory/transfers/${id}/detail`),
      apiFetch<LocationDto[]>('/inventory/locations/active'),
      // Selectable products for the draft line editor. Capped deliberately: a
      // select is the wrong control past a few hundred, and pretending
      // otherwise would ship a screen that degrades silently as a catalogue
      // grows.
      apiFetch<{ id: string; title: string }[]>(
        withSearch('/catalog/products', new URLSearchParams({ limit: '250' })),
      ),
    ]);

    const nameOf = (locationId: string) =>
      locations.data.find((location) => location.id === locationId)?.name ?? '—';

    return (
      <ReceivingDetail
        kind="transfer"
        handle={handle}
        id={transfer.data.id}
        reference={transfer.data.reference}
        status={transfer.data.status}
        version={transfer.data.version}
        lines={transferLines(transfer.data)}
        locations={locations.data}
        products={products.data}
        backPath={`/store/${handle}/transfers`}
        summary={[
          { label: 'transfers.column.origin', value: nameOf(transfer.data.originLocationId) },
          { label: 'transfers.column.destination', value: nameOf(transfer.data.destinationLocationId) },
          // Stock that has left one location and not reached the other belongs
          // to neither, and saying so is the point of showing it. The label is
          // the same `receiving.status.inTransit` the badge above it resolves.
          { label: 'receiving.status.inTransit', value: String(transfer.data.inTransit) },
        ]}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.transfers"
        title="error.load"
        resource="error.resource.transfer"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
