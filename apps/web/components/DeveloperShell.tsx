'use client';

/**
 * Web · components/DeveloperShell.tsx
 * The Dev Dashboard's frame.
 *
 * The rail is composed, not written here: rows arrive as `surface: 'developer'`
 * manifest contributions and this component has never heard of any of them.
 *
 * With one app open the panel shows that app's screens instead, under the way
 * back to all apps.
 * Layer: web.
 */

import { usePathname } from 'next/navigation';
import { useMemo } from 'react';

import { branding } from '@deservefirst/config';
import { developerPaths } from '@deservefirst/contracts';
import { DeveloperFrame, composeDeveloperNavigation, developerAppNavigation, useTranslate } from '@deservefirst/ui';

import { leaveAccount } from '../lib/leave-account';
import { railRows } from '../lib/rail-rows';
import type { NavigationDto } from '../lib/types';
import { UnsavedGuardProvider, useGuardedPush } from './platform/UnsavedGuard';

export interface DeveloperShellProps {
  readonly orgId: string;
  readonly orgName: string;
  readonly organisations: readonly { readonly id: string; readonly name: string }[];
  /** Developer-surface navigation declared by the installed modules. */
  readonly contributed: readonly NavigationDto[];
  /** What this seat may open, as issued by the server — never derived here. */
  readonly permissions: readonly string[];
  /** The organization's apps, to say which one is open. None while they are switched off. */
  readonly apps: readonly { readonly id: string; readonly name: string }[];
  /** The modules known to be switched on. */
  readonly modules: readonly string[];
  readonly accountName?: string;
  readonly children: React.ReactNode;
}

/** The guard sits outside the shell because the rail is one of the ways out. */
export function DeveloperShell(props: DeveloperShellProps) {
  return (
    <UnsavedGuardProvider>
      <Shell {...props} />
    </UnsavedGuardProvider>
  );
}

function Shell({
  orgId, orgName, organisations, contributed, permissions, apps, modules, accountName, children,
}: DeveloperShellProps) {
  const t = useTranslate();
  const push = useGuardedPush();
  const pathname = usePathname();

  const sections = useMemo(
    () => composeDeveloperNavigation(orgId, railRows(contributed), new Set(permissions)),
    [orgId, contributed, permissions],
  );
  const all = developerPaths.apps(orgId);
  const app = apps.find(({ id }) => pathname === `${all}/${id}` || pathname.startsWith(`${all}/${id}/`));

  return (
    <DeveloperFrame
      brandName={branding.platformName}
      sections={sections}
      pathname={pathname}
      root={developerPaths.root(orgId)}
      organisation={{ id: orgId, name: orgName }}
      organisations={organisations}
      accountName={accountName}
      app={
        app && {
          name: app.name,
          back: { label: t('developer.app.back'), path: all },
          items: developerAppNavigation(orgId, app.id, new Set(modules)),
        }
      }
      onNavigate={push}
      onSwitchOrganisation={(id) => push(developerPaths.root(id))}
      onSignOut={() => void leaveAccount()}
    >
      {children}
    </DeveloperFrame>
  );
}
