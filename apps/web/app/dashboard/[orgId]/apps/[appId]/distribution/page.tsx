/**
 * Web · app/dashboard/[orgId]/apps/[appId]/distribution/page.tsx
 * How merchants get an app: chosen once, then carried out here.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { AppDistribution } from '../../../../../../components/developer/AppDistribution';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { isNotFound, refusal } from '../../../../../../lib/api';
import { developerApp } from '../../../../../../lib/developer-seat';
import { keepOpen } from '../../../../../../lib/keep-open';

export default adminScreen('/dashboard/:orgId/apps/:appId/distribution', keepOpen(async function AppDistributionPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const { app, canManage } = await developerApp(orgId, appId);
    return <AppDistribution orgId={orgId} app={app} canManage={canManage} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="app.distribution.title"
        title="error.load"
        resource="error.resource.app"
        {...refusal(error)}
      />
    );
  }
}));
