/**
 * Web · app/partners/[partnerId]/settings/page.tsx
 * The partner organisation's settings (gap B03-003).
 *
 * The role decides what is offered, and it is read from the API rather than
 * passed down the tree: a layout cannot hand props to a page in the App Router,
 * and a screen that guessed the seat would offer an owner's door to a member.
 * Layer: web.
 */

import { apiFetch } from '../../../../lib/api';
import { PartnerSettings } from '../../../../components/PartnerSettings';
import type { PartnerSummaryDto } from '../../../../lib/types';

export default async function PartnerSettingsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;

  let partners: PartnerSummaryDto[] = [];
  try {
    partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
  } catch {
    partners = [];
  }

  // The layout already refused anyone who is not staff here, so a miss means the
  // read failed rather than that the person is a stranger.
  const active = partners.find((partner) => partner.id === partnerId);

  return (
    <PartnerSettings
      partnerId={partnerId}
      partnerName={active?.name ?? 'partners.organization.unnamed'}
      role={active?.role ?? 'member'}
      permissions={active?.permissions ?? []}
    />
  );
}
