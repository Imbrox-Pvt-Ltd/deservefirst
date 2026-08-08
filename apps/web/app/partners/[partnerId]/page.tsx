/**
 * Web · app/partners/[partnerId]/page.tsx
 * The agency's overview.
 * Layer: web.
 */

import { apiFetch } from '../../../lib/api';
import { PartnerOverview } from '../../../components/PartnerOverview';
import type { PartnerStoreDto, PartnerSummaryDto } from '../../../lib/types';

export default async function PartnerOverviewPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;

  let stores: PartnerStoreDto[] = [];
  try {
    stores = (await apiFetch<PartnerStoreDto[]>(`/partners/${partnerId}/stores`)).data;
  } catch {
    stores = [];
  }

  // The heading names the organisation, as the reference's home does. A page
  // called "Overview" tells somebody with two agencies open nothing at all.
  let partnerName = 'Overview';
  try {
    const partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
    partnerName = partners.find((partner) => partner.id === partnerId)?.name ?? partnerName;
  } catch {
    // The layout already proved membership; a failed read only costs the name.
  }

  return <PartnerOverview partnerId={partnerId} partnerName={partnerName} stores={stores} />;
}
