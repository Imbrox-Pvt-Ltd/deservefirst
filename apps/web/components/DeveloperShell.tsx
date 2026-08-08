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
import { PartnerFrame, type NavSection } from '@deservefirst/ui';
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
            icon: 'store',
            position: 10,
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
            icon: 'home',
            position: 20,
          },
        ],
      },

    ],
    [orgId],
  );

  return (
    <PartnerFrame
      brandName={branding.platformName}
      sections={sections}
      pathname={pathname}
      organisation={{ id: orgId, name: orgName }}
      organisations={[{ id: orgId, name: orgName }]}
      onNavigate={(path) => router.push(path)}
      onSearch={() => {}}
      onSwitchOrganisation={(id) => router.push(developerPaths.stores(id))}
      onSignOut={() => void signOut()}
    >
      {children}
    </PartnerFrame>
  );
}
