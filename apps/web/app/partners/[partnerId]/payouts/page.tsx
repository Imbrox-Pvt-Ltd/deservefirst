/**
 * Web · app/partners/[partnerId]/payouts/page.tsx
 * What the platform owes this partner (gap B03-003).
 * Layer: web.
 */

import { PartnerPayouts } from '../../../../components/PartnerPayouts';

export default async function PartnerPayoutsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  return <PartnerPayouts partnerId={partnerId} />;
}
