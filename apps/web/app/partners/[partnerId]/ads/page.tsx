/**
 * Web · app/partners/[partnerId]/ads/page.tsx
 * The reference's `/{partnerId}/ads` — now with a product behind it.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerAds, type AdCampaignDto } from '../../../../components/PartnerAds';
import { apiFetch } from '../../../../lib/api';
import { currentSession } from '../../../../lib/stores';

export default async function PartnerAdsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  const session = await currentSession();

  try {
    const response = await apiFetch<{
      campaigns: AdCampaignDto[];
      apps: { id: string; name: string }[];
      placements: string[];
    }>(`/partners/${partnerId}/ads`);

    return (
      <PartnerAds
        partnerId={partnerId}
        campaigns={response.data.campaigns}
        apps={response.data.apps}
        placements={response.data.placements}
        canManage={session?.permissions.includes('ads.manage') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.partner.appAds"
        title="error.load"
        resource="error.resource.adRequests"
        message={error instanceof Error ? error.message : 'error.unknown'}
      />
    );
  }
}
