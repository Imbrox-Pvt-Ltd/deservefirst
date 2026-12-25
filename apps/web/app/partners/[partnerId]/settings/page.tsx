/**
 * Web · app/partners/[partnerId]/settings/page.tsx
 * The partner organization's settings.
 *
 * What this seat may do is read from the API rather than passed down the tree:
 * a layout cannot hand props to a page here, and a screen that guessed the seat
 * would offer an owner's door to a member.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PartnerSettings } from '../../../../components/PartnerSettings';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { countriesByName, type PartnerDto } from '../../../../lib/partner-profile';
import type { PartnerSummaryDto } from '../../../../lib/types';

export default adminScreen('/partners/:partnerId/settings', keepOpen(async function PartnerSettingsPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  try {
    const [partner, partners, countries] = await Promise.all([
      apiFetch<PartnerDto>(`/partners/${encodeURIComponent(partnerId)}`),
      apiFetch<PartnerSummaryDto[]>('/partners'),
      countriesByName(),
    ]);
    const seat = partners.data.find(({ id }) => id === partnerId);
    return (
      <PartnerSettings
        key={partnerId}
        partner={partner.data}
        countries={countries}
        role={seat?.role ?? 'member'}
        permissions={seat?.permissions ?? []}
      />
    );
  } catch (error) {
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="nav.partner.settings" {...refusal(error)} />;
  }
}));
