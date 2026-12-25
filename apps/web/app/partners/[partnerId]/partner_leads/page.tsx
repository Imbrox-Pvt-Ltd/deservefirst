/**
 * Web · app/partners/[partnerId]/partner_leads/page.tsx
 * The Sales surface (gap B03-003).
 *
 * `partner_leads` and not `sales`: the rail says Sales because that is what a
 * partner calls the work, the URL says leads because that is what the records
 * are, and `partnerPaths.leads` is the only thing that gets to decide the
 * spelling.
 * Layer: web.
 */

import { PartnerLeads } from '../../../../components/PartnerLeads';
import { SectionNotAvailable } from '../../../../components/SectionNotAvailable';
import { adminScreen } from '../../../../lib/admin-screen';
import { moduleIsOff } from '../../../../lib/shell-modules';

export default adminScreen('/partners/:partnerId/partner_leads', async function PartnerLeadsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="nav.partner.sales" />;
  return <PartnerLeads partnerId={partnerId} />;
});
