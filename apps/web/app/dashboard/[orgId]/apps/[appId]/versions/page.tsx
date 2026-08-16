/**
 * Web · app/dashboard/[orgId]/apps/[appId]/versions/page.tsx
 * An app's versions, on the surface that builds it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { AppVersions } from '../../../../../../components/AppVersions';
import { ErrorState } from '../../../../../../components/ErrorState';
import { apiFetch, isNotFound } from '../../../../../../lib/api';
import type { AppScopeDto, AppVersionDto, PartnerAppDto } from '../../../../../../lib/types';

export default async function DeveloperAppVersionsPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [versions, apps, scopes] = await Promise.all([
      apiFetch<AppVersionDto[]>(`/partners/${orgId}/apps/${appId}/versions`),
      apiFetch<PartnerAppDto[]>(`/partners/${orgId}/apps`),
      apiFetch<AppScopeDto[]>('/oauth/scopes'),
    ]);

    const app = apps.data.find((entry) => entry.id === appId);
    if (!app) notFound();

    return (
      <AppVersions
        backUrl={developerPaths.apps(orgId)}
        partnerId={orgId}
        appId={appId}
        appName={app.name}
        versions={versions.data}
        scopes={scopes.data}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.versions"
        title="error.load"
        resource="error.resource.appVersions"
        message={error instanceof Error ? error.message : 'error.unknown'}
      />
    );
  }
}
