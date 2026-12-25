/**
 * Web · app/partners/[partnerId]/partner_leads/[kind]/page.tsx
 * The form for one kind of lead. A seat that may not send one is told so here,
 * before it has filled anything in.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { isPartnerLeadKind } from '@deservefirst/contracts';

import { ScreenRefused } from '../../../../../components/ScreenRefused';
import { PartnerLeadForm } from '../../../../../components/partners/PartnerLeadForm';
import { SectionNotAvailable } from '../../../../../components/SectionNotAvailable';
import { adminScreen } from '../../../../../lib/admin-screen';
import { keepOpen } from '../../../../../lib/keep-open';
import { countriesByName } from '../../../../../lib/partner-profile';
import { seatPermissions } from '../../../../../lib/partner-read';
import { moduleIsOff } from '../../../../../lib/shell-modules';

export default adminScreen('/partners/:partnerId/partner_leads/:kind', keepOpen(async function PartnerLeadPage({
  params,
}: {
  params: Promise<{ partnerId: string; kind: string }>;
}) {
  const { partnerId, kind } = await params;
  if (!isPartnerLeadKind(kind)) notFound();
  if (await moduleIsOff(partnerId, 'distribution')) return <SectionNotAvailable titleKey="nav.partner.leads" />;
  const [permissions, countries] = await Promise.all([seatPermissions(partnerId), countriesByName()]);
  if (!permissions.includes('referrals.manage')) return <ScreenRefused right="referrals.manage" />;
  return <PartnerLeadForm key={kind} partnerId={partnerId} kind={kind} countries={countries} />;
}));
