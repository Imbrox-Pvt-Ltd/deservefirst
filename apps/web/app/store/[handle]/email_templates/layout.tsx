/**
 * Web · app/store/[handle]/email_templates/layout.tsx
 * The words of an email belong to the settings and stand beside them, so their
 * list is brought to it here.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { SettingsColumn } from '../../../../components/SettingsColumn';
import { readSettingsList } from '../../../../lib/settings-list-read';

export default async function EmailTemplateLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const list = await readSettingsList(handle).catch(() => null);
  return (
    <>
      {list ? <SettingsColumn handle={handle} activeSection="notifications" {...list} /> : null}
      {children}
    </>
  );
}
