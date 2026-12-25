/**
 * Web · app/dashboard/[orgId]/catalogs/[id]/page.tsx
 * One catalog: what it is called, and what state it is in.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import {
  CatalogDetail,
  type CatalogAdoptionDto,
  type CatalogItemDto,
} from '../../../../../components/CatalogDetail';
import { ErrorState } from '../../../../../components/ErrorState';
import { keepOpen } from '../../../../../lib/keep-open';
import type { CatalogDto, PartnerSummaryDto } from '../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/catalogs/:id', keepOpen(async function CatalogDetailPage({
  params,
}: {
  params: Promise<{ orgId: string; id: string }>;
}) {
  const { orgId, id } = await params;

  try {
    const catalogs = await apiFetch<CatalogDto[]>(`/partners/${orgId}/catalogs`);
    const catalog = catalogs.data.find((entry) => entry.id === id);
    if (!catalog) notFound();

    /**
     * The lines, read separately from the catalog list.
     *
     * A failure here must not stop the catalog opening — the name and status
     * are still worth showing, and an empty list is indistinguishable from a
     * catalog nobody has filled in yet.
     */
    const items = await apiFetch<CatalogItemDto[]>(`/partners/${orgId}/catalogs/${id}/items`)
      .then((response) => response.data)
      .catch(() => []);

    /**
     * Who has taken it. Same treatment as the lines: a failure here must not
     * stop the catalog opening, and an empty list reads correctly as "nobody
     * yet" rather than as an error.
     */
    const adoptions = await apiFetch<CatalogAdoptionDto[]>(
      `/partners/${orgId}/catalogs/${id}/adoptions`,
    )
      .then((response) => response.data)
      .catch(() => []);

    const partners = await apiFetch<PartnerSummaryDto[]>('/partners');
    const mine = partners.data.find((partner) => partner.id === orgId);
    const canManage = (mine?.permissions ?? []).includes('catalogs.manage');

    return (
      <CatalogDetail
        orgId={orgId}
        catalog={catalog}
        items={items}
        adoptions={adoptions}
        canManage={canManage}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.developer.catalogs"
        title="error.load"
        resource="error.resource.catalog"
        {...refusal(error)}
      />
    );
  }
}));
