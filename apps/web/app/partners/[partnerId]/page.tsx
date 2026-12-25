/**
 * Web · app/partners/[partnerId]/page.tsx
 * The agency's overview.
 * Layer: web.
 */

import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch } from '../../../lib/api';
import { PartnerOverview } from '../../../components/PartnerOverview';
import { partnerModules } from '../../../lib/shell-modules';
import type { PartnerAppDto, PartnerStoreDto, PartnerSummaryDto } from '../../../lib/types';

export default adminScreen('/partners/:partnerId', async function PartnerOverviewPage({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;

  const [stores, apps, modules] = await Promise.all([
    apiFetch<PartnerStoreDto[]>(`/partners/${partnerId}/stores`).then(({ data }) => data, () => []),
    // Refused while apps are switched off, and then there is no figure for them.
    apiFetch<readonly PartnerAppDto[]>(`/partners/${partnerId}/apps`).then(({ data }) => data.length, () => null),
    partnerModules(partnerId),
  ]);

  // The heading names the organisation, as the reference's home does. A page
  // called "Overview" tells somebody with two agencies open nothing at all.
  //
  // The stand-in is a KEY (**B82-029**): the read it falls back from is the one
  // that fails on a bad day, so this is the word a French partner actually
  // sees. `PartnerOverview` resolves it, and `t()` returns a real organisation
  // name unchanged (**B67-003**).
  let partnerName = 'partners.overview.unnamed';
  let permissions: readonly string[] = [];
  try {
    const partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
    const active = partners.find((partner) => partner.id === partnerId);
    partnerName = active?.name ?? partnerName;
    permissions = active?.permissions ?? [];
  } catch {
    // The layout already proved membership; a failed read only costs the name.
  }

  return (
    <PartnerOverview
      partnerId={partnerId}
      partnerName={partnerName}
      stores={stores}
      apps={apps}
      modules={modules.on}
      permissions={permissions}
    />
  );
});
