/**
 * Web · app/partners/[partnerId]/ads/[campaignId]/page.tsx
 * One placement request, at a URL somebody can send to a colleague.
 *
 * The app NAME is resolved here rather than in the component: the list endpoint
 * already serves this partner's apps, and an id is not something anybody
 * recognises. Doing it on the server also means the screen never has to decide
 * which apps a partner may see — that answer stays where authority lives.
 * Layer: web.
 */

import { ErrorState } from '../../../../../components/ErrorState';
import { PartnerAdDetail } from '../../../../../components/PartnerAdDetail';
import type { AdCampaignDto } from '../../../../../components/PartnerAds';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import { currentSession } from '../../../../../lib/stores';

export default adminScreen('/partners/:partnerId/ads/:campaignId', keepOpen(async function PartnerAdDetailPage({
  params,
}: {
  params: Promise<{ partnerId: string; campaignId: string }>;
}) {
  const { partnerId, campaignId } = await params;

  try {
    const session = await currentSession();
    const [campaign, list] = await Promise.all([
      apiFetch<AdCampaignDto>(`/partners/${partnerId}/ads/${campaignId}`),
      apiFetch<{ apps: { id: string; name: string }[] }>(`/partners/${partnerId}/ads`),
    ]);

    const appName =
      list.data.apps.find((app) => app.id === campaign.data.appId)?.name ?? null;

    return (
      <PartnerAdDetail
        partnerId={partnerId}
        campaign={campaign.data}
        appName={appName}
        canManage={session?.permissions.includes('ads.manage') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.partner.appAds"
        title="error.load"
        resource="error.resource.adRequest"
        {...refusal(error)}
      />
    );
  }
}));
