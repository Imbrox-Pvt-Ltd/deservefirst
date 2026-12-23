/**
 * Web · app/partners/[partnerId]/payouts/page.tsx
 * What the platform owes this partner (gap B03-003).
 * Layer: web.
 */

import { PartnerPayouts } from '../../../../components/PartnerPayouts';
import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default async function PartnerPayoutsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="payouts.title" />;
  return <PartnerPayouts partnerId={partnerId} />;
}
