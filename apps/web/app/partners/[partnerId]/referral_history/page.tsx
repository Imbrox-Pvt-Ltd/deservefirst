/**
 * Web · app/partners/[partnerId]/referral_history/page.tsx
 * The stores this organization brought to the platform.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerReferrals } from '../../../../components/partners/PartnerReferrals';
import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { adminScreen } from '../../../../lib/admin-screen';
import { refusal } from '../../../../lib/api';
import { recordPage, seatPermissions, type SearchParams } from '../../../../lib/partner-read';
import type { PartnerReferralDto } from '../../../../lib/partner-records';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default adminScreen('/partners/:partnerId/referral_history', async function PartnerReferralsPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerId: string }>;
  searchParams: SearchParams;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="nav.partner.referrals" />;
  try {
    const [referrals, permissions] = await Promise.all([
      recordPage<PartnerReferralDto>(partnerId, '/distribution/referrals', searchParams),
      seatPermissions(partnerId),
    ]);
    return (
      <PartnerReferrals
        partnerId={partnerId}
        referrals={referrals}
        canSubmit={permissions.includes('referrals.manage')}
        canCreate={permissions.includes('partner.stores.create')}
      />
    );
  } catch (error) {
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="nav.partner.referrals" {...refusal(error)} />;
  }
});
