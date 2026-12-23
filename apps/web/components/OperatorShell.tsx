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

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { AdminFrame, Button, useTranslate, type NavSection } from '@deservefirst/ui';

import { signOut } from '../app/actions/auth';
import { OPERATOR_DESTINATIONS } from '../lib/operator-nav';
import { UnsavedGuardProvider, useLeave } from './platform/UnsavedGuard';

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

const SEARCH_PATH = '/platform/search';

/**
 * The rail's rows. The permission is what the frame's model asks for; the layout
 * has already refused anybody who is not an operator, and the API decides each
 * request.
 */
const SECTIONS: NavSection[] = [
  {
    id: 'primary',
    label: null,
    items: OPERATOR_DESTINATIONS.map(({ id, labelKey, path, permission }) => ({
      id,
      label: labelKey,
      labelKey,
      path,
      permission,
    })),
  },
];

export function OperatorShell({ children }: { children: ReactNode }) {
  return (
    <UnsavedGuardProvider>
      <OperatorFrame>{children}</OperatorFrame>
    </UnsavedGuardProvider>
  );
}

function OperatorFrame({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const leave = useLeave();
  const t = useTranslate();
  const go = (path: string) => leave(() => router.push(path));

  return (
    <AdminFrame
      brandName={branding.platformName}
      release={branding.release}
      sections={SECTIONS}
      settingsPath="/platform/modules"
      settingsSelected={false}
      pathname={pathname}
      homePath="/platform"
      // The platform stands where a store would. It is the thing being
      // administered, and naming it plainly is how an operator knows the blast
      // radius of what they are looking at.
      store={{ handle: 'platform', name: platformStoreName(branding.platformName) }}
      stores={[]}
      onNavigate={go}
      // Only what the search page answers: a list's own `query` is its filter.
      searchTerm={pathname === SEARCH_PATH ? (searchParams.get('query') ?? '') : ''}
      onSearch={(term) => {
        const query = term.trim();
        if (query) go(`${SEARCH_PATH}?query=${encodeURIComponent(query)}`);
      }}
      onSwitchStore={() => {}}
      onSignOut={() => leave(() => void signOut())}
    >
      <nav className="df-opnav" aria-label={t('platform.nav.label')}>
        {OPERATOR_DESTINATIONS.map(({ id, labelKey, path }) => (
          <Button
            key={id}
            size="slim"
            variant="tertiary"
            pressed={pathname === path || pathname.startsWith(`${path}/`)}
            onClick={() => go(path)}
          >
            {t(labelKey)}
          </Button>
        ))}
      </nav>
      {children}
    </AdminFrame>
  );
}
