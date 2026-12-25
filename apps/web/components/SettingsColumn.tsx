'use client';

/**
 * Web · components/SettingsColumn.tsx
 * The list of settings beside a screen of theirs that has a page of its own.
 * Layer: web.
 */

import { organizationPaths, settingsPaths } from '@deservefirst/contracts';
import { SettingsList, type SettingsListProps } from '@deservefirst/ui';

import { useGuardedPush } from './platform/UnsavedGuard';

export function SettingsColumn({
  handle,
  organizationId,
  ...list
}: Omit<SettingsListProps, 'sectionHref' | 'onNavigate'> & {
  readonly handle: string;
  readonly organizationId: string | null;
}) {
  const go = useGuardedPush();
  const hrefOf = (section: string) =>
    section === 'organization-details' && organizationId
      ? organizationPaths.details(organizationId)
      : settingsPaths.section(handle, section);
  return <SettingsList {...list} sectionHref={hrefOf} onNavigate={(section) => go(hrefOf(section))} />;
}
