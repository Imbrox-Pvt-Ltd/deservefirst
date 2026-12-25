/**
 * Web · app/partners/[partnerId]/apps/[appId]/distribution/page.tsx
 * Distribution is chosen in the Dev Dashboard; this address leads there.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { adminScreen } from '../../../../../../lib/admin-screen';

export default adminScreen('/partners/:partnerId/apps/:appId/distribution', async function PartnerAppDistributionPage({
  params,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
}) {
  const { partnerId, appId } = await params;
  redirect(developerPaths.appDistribution(partnerId, appId));
});
