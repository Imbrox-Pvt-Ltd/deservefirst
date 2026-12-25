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

import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { apiFetch, isUnauthenticated } from '../../../lib/api';
import { DeveloperShell } from '../../../components/DeveloperShell';
import { keepOpen } from '../../../lib/keep-open';
import { partnerModules } from '../../../lib/shell-modules';
import type { NavigationDto, PartnerAppDto, PartnerSummaryDto } from '../../../lib/types';

export default keepOpen(async function DeveloperLayout({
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
  } catch (error) {
    // Not an empty list: these screens would offer to create an account, or say
    // this one is not theirs. A 401 is sent to sign-in by the page above.
    if (!isUnauthenticated(error)) {
      return <SessionUnreadable error={error} resourceKey="error.resource.partners" />;
    }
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

  /**
   * This shell's own entries only.
   *
   * Filtered here rather than in the component, for the reason the store admin
   * learned the hard way: nothing filtered that surface and every partner
   * contribution rendered in a merchant's rail.
   */
  let contributed: NavigationDto[] = [];
  try {
    // One rail, asked for by name (**B-HOOK-001**).
    const response = await apiFetch<NavigationDto[]>('/platform/navigation?shell=developer');
    contributed = response.data;
  } catch {
    // The shell renders without them; a builder seeing the skeleton rail beats
    // a builder seeing a stack trace.
  }

  let accountName: string | undefined;
  try {
    const me = await apiFetch<{ firstName?: string; lastName?: string; email: string }>('/auth/me');
    const full = [me.data?.firstName, me.data?.lastName].filter(Boolean).join(' ').trim();
    accountName = full || me.data?.email;
  } catch {
    // A missing second line on the bar is not worth a failure.
  }

  /** Which modules are on, and the names of the apps: refused while apps are switched off. */
  const [modules, apps] = await Promise.all([
    partnerModules(orgId),
    apiFetch<PartnerAppDto[]>(`/partners/${encodeURIComponent(orgId)}/apps`).then(
      ({ data }) => data.map(({ id, name }) => ({ id, name })),
      () => [],
    ),
  ]);

  return (
    <DeveloperShell
      orgId={orgId}
      orgName={active.name}
      organisations={partners.map(({ id, name }) => ({ id, name }))}
      apps={apps}
      modules={modules.on}
      // The rail is answered for the session's store; this area belongs to none.
      contributed={contributed.filter(({ moduleId }) => !modules.off.includes(moduleId))}
      // The grants the server issued for this seat, so a row this person
      // cannot open is never drawn.
      permissions={active.permissions ?? []}
      accountName={accountName}
    >
      {children}
    </DeveloperShell>
  );
});
