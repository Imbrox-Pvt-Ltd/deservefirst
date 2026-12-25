/**
 * Web · app/partners/[partnerId]/apps/[appId]/overview/page.tsx
 * One app from the side that sells it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { PartnerAppOverview } from '../../../../../../components/partners/PartnerAppOverview';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { ApiError, refusal } from '../../../../../../lib/api';
import { aboutApp, recordPage } from '../../../../../../lib/partner-read';
import type { AppHistoryDto } from '../../../../../../lib/partner-records';
import { partnerModules } from '../../../../../../lib/shell-modules';

const LATEST = 5;

export default adminScreen('/partners/:partnerId/apps/:appId/overview', async function PartnerAppOverviewPage({
  params,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
}) {
  const { partnerId, appId } = await params;
  const [app, latest, modules] = await Promise.all([
    aboutApp(partnerId, appId).catch((error: unknown) => ({ error })),
    recordPage<AppHistoryDto>(partnerId, `/apps/${encodeURIComponent(appId)}/history`, Promise.resolve({}), LATEST)
      .then(({ nodes }) => nodes, () => null),
    partnerModules(partnerId),
  ]);
  if ('error' in app) {
    if (app.error instanceof ApiError && app.error.status === 404) notFound();
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="nav.partner.app.overview" {...refusal(app.error)} />;
  }
  return (
    <PartnerAppOverview partnerId={partnerId} app={app} latest={latest} builds={modules.on.includes('developer')} />
  );
});
