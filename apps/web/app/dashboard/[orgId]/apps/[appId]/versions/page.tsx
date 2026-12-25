/**
 * Web · app/dashboard/[orgId]/apps/[appId]/versions/page.tsx
 * An app's versions, on the surface that builds it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { AppVersions } from '../../../../../../components/AppVersions';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { isNotFound, refusal } from '../../../../../../lib/api';
import { developerApp } from '../../../../../../lib/developer-seat';
import { keepOpen } from '../../../../../../lib/keep-open';

export default adminScreen('/dashboard/:orgId/apps/:appId/versions', keepOpen(async function DeveloperAppVersionsPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const { app, canManage } = await developerApp(orgId, appId);
    return <AppVersions orgId={orgId} app={app} canManage={canManage} />;
  } catch (error) {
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
