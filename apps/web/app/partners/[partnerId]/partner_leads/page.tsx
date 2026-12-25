/**
 * Web · app/partners/[partnerId]/partner_leads/page.tsx
 * The leads this organization sent, and the way to send one.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerLeads } from '../../../../components/PartnerLeads';
import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { adminScreen } from '../../../../lib/admin-screen';
import { refusal } from '../../../../lib/api';
import { recordPage, seatPermissions, type SearchParams } from '../../../../lib/partner-read';
import type { PartnerLeadDto } from '../../../../lib/partner-records';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default adminScreen('/partners/:partnerId/partner_leads', async function PartnerLeadsPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerId: string }>;
  searchParams: SearchParams;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="nav.partner.leads" />;
  try {
    const [leads, permissions] = await Promise.all([
      recordPage<PartnerLeadDto>(partnerId, '/distribution/leads', searchParams),
      seatPermissions(partnerId),
    ]);
    return <PartnerLeads partnerId={partnerId} leads={leads} canSubmit={permissions.includes('referrals.manage')} />;
  } catch (error) {
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="nav.partner.leads" {...refusal(error)} />;
  }
});
