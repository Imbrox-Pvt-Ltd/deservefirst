/**
 * Web · app/dashboard/[orgId]/apps/[appId]/logs/page.tsx
 * The reference product's own URL for an app's log, kept exactly — it is what an
 * app author bookmarks and what a support reply links to. Contracted as
 * `developerPaths.appLogs` since the reference map was written, with nothing
 * behind it until now.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { AppLogs, type AppLogsDto } from '../../../../../../components/AppLogs';
import { ErrorState } from '../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';

export default adminScreen('/dashboard/:orgId/apps/:appId/logs', async function DeveloperAppLogsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; appId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId, appId } = await params;
  const search = await searchParams;

  // The filters live in the URL, so a filtered log is a destination somebody can
  // paste into a support thread.
  const asText = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');
  const type = asText(search.type);
  const outcome = asText(search.outcome);
  const days = asText(search.days);

  const query = new URLSearchParams();
  if (type) query.set('type', type);
  if (outcome) query.set('outcome', outcome);
  if (days) query.set('days', days);

  try {
    const logs = await apiFetch<AppLogsDto>(
      `/partners/${orgId}/apps/${appId}/logs${query.toString() ? `?${query}` : ''}`,
    );

    return (
      <AppLogs
        orgId={orgId}
        appId={appId}
        logs={logs.data}
        type={type}
        outcome={outcome}
        backUrl={developerPaths.app(orgId, appId)}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.appLogs"
        title="error.load"
        resource="error.resource.appLog"
        {...refusal(error)}
      />
    );
  }
});
