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

import { usePathname, useRouter } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { partnerPaths } from '@deservefirst/contracts';
import { AdminFrame, composePartnerNavigation, type ContributedNavItem } from '@deservefirst/ui';

import { signOut } from '../app/actions/auth';
import type { NavigationDto } from '../lib/types';

export interface PartnerShellProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly partners: readonly { id: string; name: string }[];
  /** Partner-surface navigation declared by the installed modules. */
  readonly contributed: readonly NavigationDto[];
  /** What this seat may open, as issued by the server — never derived here. */
  readonly permissions: readonly string[];
  readonly children: ReactNode;
}

export function PartnerShell({
  partnerId,
  partnerName,
  partners,
  contributed,
  permissions,
  children,
}: PartnerShellProps) {
  const router = useRouter();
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
            // The partner rail has one section; `surface` is what separates
            // these from a store's `primary`, and the layout filtered on it.
            section: 'primary',
            position: item.position,
            item: {
              id: item.id,
              label: item.label,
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

  const settingsPath = partnerPaths.settings(partnerId);

  return (
    <AdminFrame
      brandName={branding.platformName}
      release={branding.release}
      sections={sections}
      // The gear now opens the partner's own settings rather than bouncing to
      // the overview, which was honest only while nothing served the path.
      settingsPath={settingsPath}
      settingsSelected={pathname === settingsPath || pathname.startsWith(`${settingsPath}/`)}
      pathname={pathname}
      store={{ handle: partnerId, name: partnerName }}
      stores={partners.map((partner) => ({ handle: partner.id, name: partner.name }))}
      onNavigate={(path) => router.push(path)}
      onSearch={() => {}}
      onSwitchStore={(handle) => router.push(partnerPaths.root(handle))}
      onSignOut={() => void signOut()}
    >
      {children}
    </AdminFrame>
  );
}
