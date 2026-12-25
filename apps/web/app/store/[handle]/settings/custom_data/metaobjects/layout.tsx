/**
 * Web · app/store/[handle]/settings/custom_data/metaobjects/layout.tsx
 * A content type is a page of its own inside the settings, so their list is
 * brought to it here; `StoreSettings` draws it for every other section.
 * Layer: web.
 */

import type { ReactNode } from 'react';

import { SettingsColumn } from '../../../../../../components/SettingsColumn';
import { readSettingsList } from '../../../../../../lib/settings-list-read';

export default async function ContentTypeLayout({ children, params }: {
  children: ReactNode;
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const list = await readSettingsList(handle).catch(() => null);
  return (
    <>
      {list ? <SettingsColumn handle={handle} activeSection="custom_data" {...list} /> : null}
      {children}
    </>
  );
}
