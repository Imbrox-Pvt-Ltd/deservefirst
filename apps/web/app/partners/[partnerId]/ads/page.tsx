/**
 * Web · app/partners/[partnerId]/ads/page.tsx
 * The reference's `/{partnerId}/ads`, kept so the rail row leads somewhere that
 * explains itself rather than to a 404 (gap B03-003).
 * Layer: web.
 */

import { PartnerAds } from '../../../../components/PartnerAds';

export default async function PartnerAdsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  return <PartnerAds partnerId={partnerId} />;
}
