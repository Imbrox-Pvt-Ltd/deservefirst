'use client';

/**
 * Web · components/security/OrganizationSecurity.tsx
 * The frame of a security page that stands outside every store.
 * Layer: web.
 */

import { Page, themeMeta, useTranslate, useWindowTitle } from '@deservefirst/ui';

import type { SecurityPlaces, SecurityView } from '../../lib/organization-security';
import { useGuardedPush } from '../platform/UnsavedGuard';
import { SecurityPages, securityHead } from './SecurityPages';

export function OrganizationSecurity({ view, places, backTo }: {
  readonly view: SecurityView;
  readonly places: SecurityPlaces;
  /** Where the first page of a section leads back to. */
  readonly backTo: string;
}) {
  const t = useTranslate();
  const go = useGuardedPush();
  const { title, parent, action } = securityHead(t, view, places);
  useWindowTitle(title, { brand: themeMeta.platformName });
  return (
    <main className="df-alone">
      <Page
        title={title}
        narrowWidth
        backAction={{ content: parent?.title ?? t('nav.store.settings'), onAction: () => go(parent?.href ?? backTo) }}
        primaryAction={action ? { ...action, icon: 'plus', onAction: () => go(action.url) } : undefined}
      >
        <SecurityPages view={view} places={places} onGo={go} />
      </Page>
    </main>
  );
}
