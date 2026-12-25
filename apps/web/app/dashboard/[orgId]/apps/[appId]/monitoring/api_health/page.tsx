/**
 * Web · app/dashboard/[orgId]/apps/[appId]/monitoring/api_health/page.tsx
 * The reference product's own URL, kept exactly — it is what an app author
 * bookmarks and what a support reply links to.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { AppHealth } from '../../../../../../../components/AppHealth';
import { ErrorState } from '../../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../lib/api';
import type { AppHealthDto, PartnerAppDto } from '../../../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId/monitoring/api_health', async function DeveloperAppHealthPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [health, apps] = await Promise.all([
      apiFetch<AppHealthDto>(`/partners/${orgId}/apps/${appId}/health`),
      apiFetch<PartnerAppDto[]>(`/partners/${orgId}/apps`),
    ]);

    const app = apps.data.find((entry) => entry.id === appId);
    if (!app) notFound();

    return (
      <AppHealth appName={app.name} health={health.data} backUrl={developerPaths.apps(orgId)} />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.apiHealth"
        title="error.load"
        resource="error.resource.appApiHealth"
        {...refusal(error)}
      />
    );
  }
});
