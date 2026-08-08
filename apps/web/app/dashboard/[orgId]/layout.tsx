/**
 * Web · app/dashboard/[orgId]/layout.tsx
 * The Dev Dashboard shell — the builder's surface, separate from Partner.
 *
 * ADR 0001 D9 splits the two on purpose: a partner ORGANISATION is about
 * distribution, listings and payouts, while building — dev stores, apps,
 * catalogs — belongs to whoever writes the code. The reference product does the
 * same split across two hosts. Locally we split by path, which is the same
 * information architecture without needing DNS to try it.
 *
 * The membership check is here rather than in each screen, for the reason the
 * partner shell gives: an id in a URL is a guess until proven otherwise, and
 * proving it once per surface is the only way it cannot be forgotten on the
 * fifth screen somebody adds.
 * Layer: web.
 */

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { apiFetch } from '../../../lib/api';
import { DeveloperShell } from '../../../components/DeveloperShell';
import type { PartnerSummaryDto } from '../../../lib/types';

export default async function DeveloperLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  let partners: PartnerSummaryDto[] = [];
  try {
    partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
  } catch {
    partners = [];
  }

  /**
   * The organisation behind a Dev Dashboard is the partner the person works
   * for, so membership is the same question and the same answer.
   *
   * Not on the staff list is indistinguishable from not existing, deliberately:
   * a different answer for each would let a stranger discover real ids.
   */
  const active = partners.find((partner) => partner.id === orgId);
  if (!active) redirect('/partners');

  return (
    <DeveloperShell orgId={orgId} orgName={active.name}>
      {children}
    </DeveloperShell>
  );
}
