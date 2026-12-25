/**
 * Web · app/dashboard/[orgId]/catalogs/page.tsx
 * The catalogs this organisation offers (gap B03-003).
 *
 * Batch 08 served this address honestly while the product did not exist. It
 * exists now, so the honest placeholder is gone — which is what installing a
 * module is supposed to mean.
 * Layer: web.
 */

import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { CatalogList } from '../../../../components/CatalogList';
import { ErrorState } from '../../../../components/ErrorState';
import type { CatalogDto, PartnerSummaryDto } from '../../../../lib/types';

const STATUSES = ['draft', 'published', 'archived'] as const;

export default adminScreen('/dashboard/:orgId/catalogs', async function CatalogsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId } = await params;
  const requested = (await searchParams).status;
  // An unknown value shows everything rather than nothing: a stale link should
  // land on the catalogs, not on an empty screen that reads as loss.
  const status = STATUSES.includes(requested as never)
    ? (requested as (typeof STATUSES)[number])
    : 'all';

  let catalogs: CatalogDto[] = [];
  let canManage = false;

  try {
    const query = status === 'all' ? '' : `?status=${status}`;
    catalogs = (await apiFetch<CatalogDto[]>(`/partners/${orgId}/catalogs${query}`)).data;

    // What this seat may do, from the server's own answer — never guessed here.
    const partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
    const mine = partners.find((partner) => partner.id === orgId);
    canManage = (mine?.permissions ?? []).includes('catalogs.manage');
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.developer.catalogs"
        title="error.load"
        resource="error.resource.catalogs"
        {...refusal(error)}
      />
    );
  }

  return (
    <CatalogList orgId={orgId} catalogs={catalogs} status={status} canManage={canManage} />
  );
});
