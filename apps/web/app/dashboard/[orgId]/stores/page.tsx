/**
 * Web · app/dashboard/[orgId]/stores/page.tsx
 * The stores a builder works in. An address that still names one of the old
 * tabs shows the same table.
 * Layer: web.
 */

import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { currentSession } from '../../../../lib/stores';
import { DeveloperStores } from '../../../../components/DeveloperStores';
import { ErrorState } from '../../../../components/ErrorState';
import type { PartnerStoreDto, PartnerSummaryDto } from '../../../../lib/types';

export default adminScreen('/dashboard/:orgId/stores', keepOpen(async function DeveloperStoresPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  let stores: PartnerStoreDto[] = [];
  let canRequest = false;

  try {
    stores = (await apiFetch<PartnerStoreDto[]>(`/partners/${orgId}/stores`)).data;
    const partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
    // Members may look; creating a store is an admin's call — the same
    // rule the partner surface applies, read from the same place.
    const role = partners.find((partner) => partner.id === orgId)?.role;
    canRequest = role === 'owner' || role === 'admin';
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.developer.stores"
        title="error.load"
        resource="error.resource.stores"
        {...refusal(error)}
      />
    );
  }

  const open = (await currentSession())?.stores.map((store) => store.handle) ?? [];
  return (
    <DeveloperStores orgId={orgId} stores={stores} open={open} canRequest={canRequest} />
  );
}));
