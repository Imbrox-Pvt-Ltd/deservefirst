'use client';

/**
 * Web · components/PartnerShell.tsx
 * The partner dashboard's chrome.
 *
 * The same frame the store admin uses, with the partner in the place of the
 * store. That is not a shortcut — it is the correct analogy: the switcher in
 * the top-left picks which account you are working inside, and a person who
 * works at two agencies needs exactly what a person with two stores needs.
 *
 * The navigation is composed from module manifests, exactly like the store
 * admin's. It was nearly written as a list in this file — Overview, Stores,
 * Sales, Apps, Themes, Payouts — which reads as harmless until you notice what
 * it costs: installing a referrals module would leave the rail unchanged, and
 * somebody would have to come back and edit this component to reveal it. The
 * store rail stopped working that way at §31.2 and the partner rail has no
 * claim to be the exception.
 *
 * So this holds no destinations at all. It renders what the server composed
 * from `surface: 'partner'` contributions, filtered by the grants that same
 * server issued.
 * Layer: web.
 */

import { usePathname } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { partnerPaths } from '@deservefirst/contracts';
import { PartnerFrame, composePartnerNavigation, type ContributedNavItem } from '@deservefirst/ui';

import { leaveAccount } from '../lib/leave-account';
import type { NavigationDto } from '../lib/types';
import { UnsavedGuardProvider, useGuardedPush } from './platform/UnsavedGuard';

export interface PartnerShellProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly partners: readonly { id: string; name: string }[];
  /** Partner-surface navigation declared by the installed modules. */
  readonly contributed: readonly NavigationDto[];
  /** What this seat may open, as issued by the server — never derived here. */
  readonly permissions: readonly string[];
  /** Who is signed in, shown under the organisation name as the reference does. */
  readonly accountName?: string;
  readonly children: ReactNode;
}

/** The guard sits outside the shell because the rail is one of the ways out. */
export function PartnerShell(props: PartnerShellProps) {
  return (
    <UnsavedGuardProvider>
      <Shell {...props} />
    </UnsavedGuardProvider>
  );
}

function Shell({
  partnerId,
  partnerName,
  partners,
  contributed,
  permissions,
  accountName,
  children,
}: PartnerShellProps) {
  const push = useGuardedPush();
  const pathname = usePathname();

  // The permission each entry names is the PARTNER's own, not a store's. The
  // frame carries it; the gate that matters is the service, which checks the
  // acting user's seat on every call.
  const sections = useMemo(
    () =>
      composePartnerNavigation(
        partnerId,
        contributed.map(
          (item): ContributedNavItem => ({
            // `surface` is what separated these from a store's entries; the
            // section is which GROUP of the partner rail they land in, and a
            // module gets to say — Payouts belongs beside Team, not Sales.
            section: item.section === 'admin' ? 'admin' : 'primary',
            position: item.position,
            item: {
              id: item.id,
              label: item.label,
              // Same passthrough as the store shell — three rails, one rule
              // (**B70-004**).
              ...(item.labelKey === undefined ? {} : { labelKey: item.labelKey }),
              path: item.path,
              permission: item.permission,
              icon: item.icon,
            },
          }),
        ),
        new Set(permissions),
      ),
    [partnerId, contributed, permissions],
  );

  return (
    <PartnerFrame
      brandName={branding.platformName}
      sections={sections}
      pathname={pathname}
      organisation={{ id: partnerId, name: partnerName }}
      organisations={partners.map((partner) => ({ id: partner.id, name: partner.name }))}
      accountName={accountName}
      onNavigate={(path) => push(path)}
      /**
       * The box asks a real question now.
       *
       * It was wired to `() => {}` for several batches — the most prominent
       * dead control on the screen — and then removed rather than left lying
       * (R5). It comes back because there is finally something to search: the
       * stores, apps and catalogs this seat can already reach.
       */
      onSearch={(term) => {
        const trimmed = term.trim();
        push(
          trimmed
            ? `${partnerPaths.search(partnerId)}?q=${encodeURIComponent(trimmed)}`
            : partnerPaths.search(partnerId),
        );
      }}
      onSwitchOrganisation={(id) => push(partnerPaths.root(id))}
      onSignOut={() => void leaveAccount()}
    >
      {children}
    </PartnerFrame>
  );
}
