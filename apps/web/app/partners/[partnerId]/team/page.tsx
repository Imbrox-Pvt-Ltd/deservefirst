/**
 * Web · app/partners/[partnerId]/team/page.tsx
 * The partner's own staff.
 *
 * A list that could not be read says so: an empty one would say that nobody
 * works here.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerTeam } from '../../../../components/PartnerTeam';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import type { PartnerStaffDto, PartnerSummaryDto } from '../../../../lib/types';

export default adminScreen('/partners/:partnerId/team', keepOpen(async function PartnerTeamPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  try {
    const [staff, partners] = await Promise.all([
      apiFetch<PartnerStaffDto[]>(`/partners/${encodeURIComponent(partnerId)}/staff`),
      apiFetch<PartnerSummaryDto[]>('/partners'),
    ]);
    const seat = partners.data.find(({ id }) => id === partnerId);
    return (
      <PartnerTeam
        partnerId={partnerId}
        staff={staff.data}
        canManage={seat?.permissions?.includes('partner.staff.manage') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState title="error.load" resource="error.resource.partners" pageTitle="team.title" {...refusal(error)} />
    );
  }
}));
