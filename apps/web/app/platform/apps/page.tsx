/**
 * Web · app/platform/apps/page.tsx
 * A failed read is an error here, never an empty list.
 * Layer: web.
 */

import { PlatformLoadError } from '../../../components/platform/PlatformLoadError';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../lib/api';
import { PlatformApps } from '../../../components/PlatformApps';
import { keepOpen } from '../../../lib/keep-open';
import type { PlatformAppDto } from '../../../lib/types';

export default adminScreen('/platform/apps', keepOpen(async function PlatformPlatformAppsPage() {
  let data: PlatformAppDto[];
  try {
    data = (await apiFetch<PlatformAppDto[]>('/platform/apps')).data;
  } catch (error) {
    return (
      <PlatformLoadError titleKey="nav.partner.apps" resourceKey="platform.resource.apps" error={refusal(error)} />
    );
  }

  return <PlatformApps apps={data} />;
}));
