/**
 * Web · app/dashboard/[orgId]/apps/[appId]/versions/new/page.tsx
 * A new version of an app, filled in from the last one released.
 * Layer: web.
 */

import { notFound, redirect, unstable_rethrow } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../../components/ErrorState';
import { AppVersionForm } from '../../../../../../../components/developer/AppVersionForm';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../lib/api';
import { developerApp } from '../../../../../../../lib/developer-seat';
import { keepOpen } from '../../../../../../../lib/keep-open';
import type { AppScopeDto } from '../../../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId/versions/new', keepOpen(async function NewAppVersionPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [{ app, canManage }, { data: scopes }] = await Promise.all([
      developerApp(orgId, appId), apiFetch<AppScopeDto[]>('/oauth/scopes'),
    ]);
    if (!canManage) redirect(developerPaths.appVersions(orgId, appId));
    return <AppVersionForm orgId={orgId} app={app} draft={null} scopes={scopes} />;
  } catch (error) {
    unstable_rethrow(error);
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="app.versions.new"
        title="error.load"
        resource="error.resource.appVersions"
        {...refusal(error)}
      />
    );
  }
}));
