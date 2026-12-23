'use client';

/**
 * Web · components/DeveloperShell.tsx
 * The Dev Dashboard's frame.
 *
 * The rail is composed, not written here. It held a hardcoded list until Batch
 * 08 — which §4.6.2 names outright as the anti-pattern, "closed developer rail
 * grown per feature in shell" — so adding Apps meant editing this file, and so
 * would the next one. Rows now arrive as `surface: 'developer'` manifest
 * contributions and this component has never heard of any of them.
 *
 * The way back to the partner organisation is explicit, because the split is
 * the point and somebody who lands here needs to know the other half exists —
 * distribution, listings and payouts stayed there.
 *
 * It wears the PARTNER chrome, not the merchant admin's. Both halves belong to
 * the same person doing the same job, and clicking "Stores" on the partner rail
 * used to drop you from a white bar onto a black one — the reference keeps its
 * build surface in the partner family, and so does this. The merchant's dark
 * chrome stays where it belongs, inside a store.
 * Layer: web.
 */

import { useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { branding } from '@deservefirst/config';
import { PartnerFrame, composeDeveloperNavigation, type ContributedNavItem } from '@deservefirst/ui';
import { developerPaths, partnerPaths } from '@deservefirst/contracts';

import { leaveAccount } from '../lib/leave-account';
import type { NavigationDto } from '../lib/types';

export interface DeveloperShellProps {
  readonly orgId: string;
  readonly orgName: string;
  /** Developer-surface navigation declared by the installed modules. */
  readonly contributed: readonly NavigationDto[];
  /** What this seat may open, as issued by the server — never derived here. */
  readonly permissions: readonly string[];
  readonly accountName?: string;
  readonly children: React.ReactNode;
}

export function DeveloperShell({
  orgId,
  orgName,
  contributed,
  permissions,
  accountName,
  children,
}: DeveloperShellProps) {
  const router = useRouter();
  const pathname = usePathname();

  const sections = useMemo(
    () =>
      composeDeveloperNavigation(
        orgId,
        contributed.map(
          (item): ContributedNavItem => ({
            section: 'primary',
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
    [orgId, contributed, permissions],
  );

  return (
    <PartnerFrame
      brandName={branding.platformName}
      sections={sections}
      pathname={pathname}
      organisation={{ id: orgId, name: orgName }}
      organisations={[{ id: orgId, name: orgName }]}
      accountName={accountName}
      onNavigate={(path) => router.push(path)}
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
        router.push(
          trimmed
            ? `${partnerPaths.search(orgId)}?q=${encodeURIComponent(trimmed)}`
            : partnerPaths.search(orgId),
        );
      }}
      onSwitchOrganisation={(id) => router.push(developerPaths.stores(id))}
      onSignOut={() => void leaveAccount()}
    >
      {children}
    </PartnerFrame>
  );
}
