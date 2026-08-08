'use client';

/**
 * Web · components/DeveloperShell.tsx
 * The Dev Dashboard's frame.
 *
 * Deliberately thin: this batch builds the Stores surface, and a rail listing
 * Apps, Catalogs and monitoring that all resolve to nothing would be five dead
 * controls pretending to be a product (R5). Entries arrive as their screens do.
 *
 * The way back to the partner organisation is explicit, because the split is
 * the point and somebody who lands here needs to know the other half exists —
 * distribution, listings and payouts stayed there.
 * Layer: web.
 */

import { useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { branding } from '@deservefirst/config';
import { AdminFrame, type NavSection } from '@deservefirst/ui';
import { developerPaths, partnerPaths } from '@deservefirst/contracts';

import { signOut } from '../app/actions/auth';

export interface DeveloperShellProps {
  readonly orgId: string;
  readonly orgName: string;
  readonly children: React.ReactNode;
}

export function DeveloperShell({ orgId, orgName, children }: DeveloperShellProps) {
  const router = useRouter();
  const pathname = usePathname();

  const sections = useMemo(
    (): NavSection[] => [
      {
        id: 'primary',
        label: null,
        items: [
          {
            id: 'stores',
            label: 'Stores',
            path: developerPaths.stores(orgId),
            permission: 'partner.read',
          },
          /**
           * The way back to the other half of the split.
           *
           * Somebody who lands here needs to know distribution, listings and
           * payouts still exist and live over there — a Dev Dashboard with no
           * route back reads as the whole product.
           */
          {
            id: 'partner-organization',
            label: 'Partner organization',
            path: partnerPaths.root(orgId),
            permission: 'partner.read',
          },
        ],
      },

    ],
    [orgId],
  );

  return (
    <AdminFrame
      brandName={branding.platformName}
      release={branding.release}
      sections={sections}
      // No settings screen here yet; the gear points at the surface that exists
      // rather than at a route that would 404.
      settingsPath={developerPaths.stores(orgId)}
      settingsSelected={false}
      pathname={pathname}
      store={{ handle: orgId, name: orgName }}
      stores={[{ handle: orgId, name: orgName }]}
      onNavigate={(path) => router.push(path)}
      onSearch={() => {}}
      onSwitchStore={(handle) => router.push(developerPaths.stores(handle))}
      onSignOut={() => void signOut()}
    >
      {children}
    </AdminFrame>
  );
}
