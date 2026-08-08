/**
 * Web · app/dashboard/[orgId]/catalogs/[id]/page.tsx
 * One catalog: what it is called, and what state it is in.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { apiFetch, isNotFound } from '../../../../../lib/api';
import { CatalogDetail } from '../../../../../components/CatalogDetail';
import { ErrorState } from '../../../../../components/ErrorState';
import type { CatalogDto, PartnerSummaryDto } from '../../../../../lib/types';

export default async function CatalogDetailPage({
  params,
}: {
  params: Promise<{ orgId: string; id: string }>;
}) {
  const { orgId, id } = await params;

  try {
    const catalogs = await apiFetch<CatalogDto[]>(`/partners/${orgId}/catalogs`);
    const catalog = catalogs.data.find((entry) => entry.id === id);
    if (!catalog) notFound();

    const partners = await apiFetch<PartnerSummaryDto[]>('/partners');
    const mine = partners.data.find((partner) => partner.id === orgId);
    const canManage = (mine?.permissions ?? []).includes('catalogs.manage');

    return <CatalogDetail orgId={orgId} catalog={catalog} canManage={canManage} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="Catalog"
        title="Could not load this catalog"
        message={error instanceof Error ? error.message : 'Unknown error'}
      />
    );
  }
}
