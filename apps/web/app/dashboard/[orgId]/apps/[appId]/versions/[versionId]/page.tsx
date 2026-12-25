/**
 * Web · app/dashboard/[orgId]/apps/[appId]/versions/[versionId]/page.tsx
 * One version. A draft is written here; a released one is only read.
 * Layer: web.
 */

import { notFound, unstable_rethrow } from 'next/navigation';

import { ErrorState } from '../../../../../../../components/ErrorState';
import { AppVersionForm } from '../../../../../../../components/developer/AppVersionForm';
import { AppVersionView } from '../../../../../../../components/developer/AppVersionView';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../lib/api';
import { developerApp } from '../../../../../../../lib/developer-seat';
import { keepOpen } from '../../../../../../../lib/keep-open';
import type { AppScopeDto } from '../../../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId/versions/:versionId', keepOpen(async function AppVersionPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string; versionId: string }>;
}) {
  const { orgId, appId, versionId } = await params;

  try {
    const { app, canManage } = await developerApp(orgId, appId);
    const version = app.versions.find(({ id }) => id === versionId);
    if (!version) notFound();
    if (version.status === 'released' || !canManage) return <AppVersionView orgId={orgId} app={app} version={version} />;

    const { data: scopes } = await apiFetch<AppScopeDto[]>('/oauth/scopes');
    return <AppVersionForm key={version.id} orgId={orgId} app={app} draft={version} scopes={scopes} />;
  } catch (error) {
    unstable_rethrow(error);
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.versions"
        title="error.load"
        resource="error.resource.appVersions"
        {...refusal(error)}
      />
    );
  }
}));
