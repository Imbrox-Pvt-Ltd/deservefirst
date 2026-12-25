/**
 * Web · app/dashboard/[orgId]/apps/[appId]/page.tsx
 * One app, and the ways into what it is doing.
 *
 * `developerPaths.app` declared this URL and nothing served it, so an app's id
 * in a link went nowhere. It is a hub rather than a fourth list: versions,
 * functions and API health are the three surfaces this platform actually has
 * for an app, and each is a real screen reached from here.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { AppOverview } from '../../../../../components/AppOverview';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { partnerModules } from '../../../../../lib/shell-modules';
import type { PartnerAppDto } from '../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId', async function DeveloperAppPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [apps, modules] = await Promise.all([
      apiFetch<PartnerAppDto[]>(`/partners/${orgId}/apps`),
      partnerModules(orgId),
    ]);
    const app = apps.data.find((entry) => entry.id === appId);
    if (!app) notFound();

    return <AppOverview orgId={orgId} app={app} modules={modules.on} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.app"
        title="error.load"
        resource="error.resource.app"
        {...refusal(error)}
      />
    );
  }
});
