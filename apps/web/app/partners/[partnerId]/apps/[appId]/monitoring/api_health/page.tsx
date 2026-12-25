/**
 * Web · app/partners/[partnerId]/apps/[appId]/monitoring/api_health/page.tsx
 * Moved to the Dev Dashboard with the rest of the build surface; kept as a
 * redirect because it is a bookmark and a link in old support replies.
 * Layer: web.
 */

import { permanentRedirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { adminScreen } from '../../../../../../../lib/admin-screen';

export default adminScreen('/partners/:partnerId/apps/:appId/monitoring/api_health', async function PartnerAppHealthMoved({
  params,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
}) {
  const { partnerId, appId } = await params;
  permanentRedirect(developerPaths.appApiHealth(partnerId, appId));
});
