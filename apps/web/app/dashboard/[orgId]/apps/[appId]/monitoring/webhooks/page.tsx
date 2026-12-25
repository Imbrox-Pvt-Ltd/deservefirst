/**
 * Web · app/dashboard/[orgId]/apps/[appId]/monitoring/webhooks/page.tsx
 * The reference product's own URL, kept exactly. Contracted as
 * `developerPaths.appWebhookMonitoring` with nothing behind it until now.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import {
  AppWebhookMonitoring,
  type AppWebhookMonitoringDto,
} from '../../../../../../../components/AppWebhookMonitoring';
import { ErrorState } from '../../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../lib/api';

export default adminScreen('/dashboard/:orgId/apps/:appId/monitoring/webhooks', async function DeveloperAppWebhooksPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const monitoring = await apiFetch<AppWebhookMonitoringDto>(
      `/partners/${orgId}/apps/${appId}/monitoring/webhooks`,
    );

    return (
      <AppWebhookMonitoring
        monitoring={monitoring.data}
        backUrl={developerPaths.app(orgId, appId)}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.webhooks"
        title="error.load"
        resource="error.resource.appWebhooks"
        {...refusal(error)}
      />
    );
  }
});
