/**
 * Web · app/dashboard/[orgId]/apps/[appId]/settings/page.tsx
 * An app’s settings: its credentials.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { AppSettings } from '../../../../../../components/developer/AppSettings';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { isNotFound, refusal } from '../../../../../../lib/api';
import { developerApp } from '../../../../../../lib/developer-seat';

export default adminScreen('/dashboard/:orgId/apps/:appId/settings', async function AppSettingsPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const { app, canManage } = await developerApp(orgId, appId);
    return <AppSettings orgId={orgId} app={app} canManage={canManage} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="app.settings.title"
        title="error.load"
        resource="error.resource.app"
        {...refusal(error)}
      />
    );
  }
});
