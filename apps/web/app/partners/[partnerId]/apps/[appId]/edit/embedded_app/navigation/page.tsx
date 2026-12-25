/**
 * Web · app/partners/[partnerId]/apps/[appId]/edit/embedded_app/navigation/page.tsx
 * The icon an app has in the admin of the stores that installed it.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { PartnerAppNavigation } from '../../../../../../../../components/partners/PartnerAppNavigation';
import { adminScreen } from '../../../../../../../../lib/admin-screen';
import { ApiError, refusal } from '../../../../../../../../lib/api';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import { aboutApp, seatPermissions } from '../../../../../../../../lib/partner-read';

export default adminScreen('/partners/:partnerId/apps/:appId/edit/embedded_app/navigation', keepOpen(async function PartnerAppNavigationPage({
  params,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
}) {
  const { partnerId, appId } = await params;
  try {
    const [app, permissions] = await Promise.all([aboutApp(partnerId, appId), seatPermissions(partnerId)]);
    return (
      <PartnerAppNavigation
        key={app.id}
        partnerId={partnerId}
        app={app}
        canManage={permissions.includes('partner.apps.manage')}
      />
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    return <ErrorState title="error.load" resource="error.resource.partners" pageTitle="partner.appNav.title" {...refusal(error)} />;
  }
}));
