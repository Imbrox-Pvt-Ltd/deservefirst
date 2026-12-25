/**
 * Web · app/dashboard/[orgId]/apps/[appId]/monitoring/function/page.tsx
 * An app's Functions, at the URL the contract declares for them.
 *
 * `developerPaths.appFunctionMonitoring` names this path; the partner surface
 * serves the same screen at `/apps/{id}/functions`. Both stay: the contract's
 * path is what a bookmark and a support reply use, and the partner one is what
 * already existed.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { AppFunctions } from '../../../../../../../components/AppFunctions';
import { ErrorState } from '../../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../lib/api';
import { keepOpen } from '../../../../../../../lib/keep-open';
import type { FunctionDeploymentDto, FunctionPointDto, PartnerAppDto } from '../../../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId/monitoring/function', keepOpen(async function DeveloperAppFunctionsPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [deployments, apps, points] = await Promise.all([
      apiFetch<FunctionDeploymentDto[]>(`/partners/${orgId}/apps/${appId}/functions`),
      apiFetch<PartnerAppDto[]>(`/partners/${orgId}/apps`),
      apiFetch<FunctionPointDto[]>('/functions/points'),
    ]);

    const app = apps.data.find((entry) => entry.id === appId);
    if (!app) notFound();

    return (
      <AppFunctions
        partnerId={orgId}
        appId={appId}
        appName={app.name}
        deployments={deployments.data}
        points={points.data}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.functions"
        title="error.load"
        resource="error.resource.appFunctions"
        {...refusal(error)}
      />
    );
  }
}));
