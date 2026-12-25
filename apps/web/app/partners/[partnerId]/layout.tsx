/**
 * Web · app/partners/[partnerId]/layout.tsx
 * Everything inside one partner renders in the partner shell.
 *
 * The membership check is here and not in the screens: a partner id in a URL is
 * a guess until proven otherwise, and proving it once per surface is the only
 * way it cannot be forgotten on the fifth screen somebody adds.
 * Layer: web.
 */

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { apiFetch, isUnauthenticated } from '../../../lib/api';
import { PartnerShell } from '../../../components/PartnerShell';
import { keepOpen } from '../../../lib/keep-open';
import { partnerModules } from '../../../lib/shell-modules';
import type { NavigationDto, PartnerAppDto, PartnerSummaryDto } from '../../../lib/types';

export default keepOpen(async function PartnerLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;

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

  const active = partners.find((partner) => partner.id === partnerId);
  // Not on the staff list is indistinguishable from not existing, on purpose:
  // a different answer for each would let a stranger discover real partner ids.
  if (!active) redirect('/partners');

  /**
   * The rail, from the same registry the store admin reads.
   *
   * Filtered to the partner surface here rather than in the shell: the shell
   * should never see a store's entries at all, and a client component deciding
   * which shell an entry belongs to is one refactor away from showing a
   * merchant's Orders inside an agency.
   */
  let contributed: NavigationDto[] = [];
  try {
    // One rail, asked for by name — see the store shell for why this stopped
    // being a filter in three browsers (**B-HOOK-001**).
    const response = await apiFetch<NavigationDto[]>('/platform/navigation?shell=partner');
    contributed = response.data;
  } catch {
    // The shell must render even when the API is down — a partner seeing the
    // skeleton rail is better than a partner seeing a stack trace.
  }

  /**
   * Who is signed in, for the account block. Read here rather than taken from
   * the session cookie: the shell shows it beside the organisation name, and a
   * name that went stale would be the one thing on the bar nobody re-reads.
   */
  let accountName: string | undefined;
  try {
    const me = await apiFetch<{ firstName?: string; lastName?: string; email: string }>('/auth/me');
    const full = [me.data?.firstName, me.data?.lastName].filter(Boolean).join(' ').trim();
    accountName = full || me.data?.email;
  } catch {
    // The bar renders without it; a missing second line is not worth a failure.
  }

  const [{ off }, apps] = await Promise.all([
    partnerModules(partnerId),
    // Refused while apps are switched off, and then none of them is open.
    apiFetch<PartnerAppDto[]>(`/partners/${encodeURIComponent(partnerId)}/apps`).then(
      ({ data }) => data.map(({ id, name }) => ({ id, name })), () => [],
    ),
  ]);

  return (
    <PartnerShell
      partnerId={partnerId}
      partnerName={active.name}
      partners={partners.map((partner) => ({ id: partner.id, name: partner.name }))}
      // The rail is answered for the session's store; this area belongs to none.
      contributed={contributed.filter(({ moduleId }) => !off.includes(moduleId))}
      // The grants the server issued for this seat, so an entry this person
      // cannot open is never drawn.
      permissions={active.permissions ?? []}
      apps={apps}
      accountName={accountName}
    >
      {children}
    </PartnerShell>
  );
});
