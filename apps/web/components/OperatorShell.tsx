'use client';

/**
 * Web · components/OperatorShell.tsx
 * The platform operator's chrome.
 *
 * Same frame as the store admin and the partner dashboard, with the platform
 * itself in the place of the store. There is no switcher — an operator works on
 * one platform, and a control that only ever has one option is a control that
 * teaches somebody it might have two.
 *
 * Kept visibly distinct from a merchant's admin on purpose. Every screen behind
 * this shell acts on EVERY store at once, and a surface that looks like the one
 * where actions affect a single store is a surface where that gets forgotten.
 * Layer: web.
 */

import { usePathname, useRouter } from 'next/navigation';
import { useMemo, type ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { AdminFrame, type NavSection } from '@deservefirst/ui';

import { signOut } from '../app/actions/auth';

/**
 * The name the platform wears where a store would (**B82-038**, **B67-003**).
 *
 * `` `${branding.platformName} platform` `` is the configured brand plus a
 * noun, and it stays English because the brand is not copy — translating the
 * noun around a name the merchant did not choose would be the platform writing
 * a language into its own lockup. Named as a function rather than left as a
 * `name:` literal, the same move `seedFieldName` made: the position says what
 * the value is, and no detector has to be told about it.
 */
const platformStoreName = (platformName: string) => `${platformName} platform`;

export function OperatorShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const sections = useMemo(
    (): NavSection[] => [
      {
        id: 'primary',
        label: null,
        items: [
          {
            id: 'apps',
            label: 'nav.section.apps',
            labelKey: 'nav.section.apps',
            path: '/platform/apps',
            permission: 'platform.apps.suspend',
          },
          {
            id: 'reviews',
            label: 'page.scopeRequests',
            labelKey: 'page.scopeRequests',
            path: '/platform/reviews',
            permission: 'platform.apps.review',
          },
          {
            id: 'explorer',
            label: 'page.apiExplorer',
            labelKey: 'page.apiExplorer',
            path: '/platform/explorer',
            permission: 'platform.modules.manage',
          },
          {
            id: 'modules',
            label: 'page.modules',
            labelKey: 'page.modules',
            path: '/platform/modules',
            permission: 'platform.modules.manage',
          },
        ],
      },
    ],
    [],
  );

  return (
    <AdminFrame
      brandName={branding.platformName}
      release={branding.release}
      sections={sections}
      settingsPath="/platform/modules"
      settingsSelected={false}
      pathname={pathname}
      // The platform stands where a store would. It is the thing being
      // administered, and naming it plainly is how an operator knows the blast
      // radius of what they are looking at.
      store={{ handle: 'platform', name: platformStoreName(branding.platformName) }}
      stores={[]}
      onNavigate={(path) => router.push(path)}
      onSearch={() => {}}
      onSwitchStore={() => {}}
      onSignOut={() => void signOut()}
    >
      {children}
    </AdminFrame>
  );
}
