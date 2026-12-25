/**
 * Web · app/partners/[partnerId]/apps/[appId]/functions/page.tsx
 * Moved to the Dev Dashboard, at the URL the contract names for it
 * (`developerPaths.appFunctionMonitoring`). Kept as a redirect: this path is a
 * bookmark, and the contract's own spelling is the one that should survive.
 * Layer: web.
 */

import { permanentRedirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { adminScreen } from '../../../../../../lib/admin-screen';

export default adminScreen('/partners/:partnerId/apps/:appId/functions', async function PartnerAppFunctionsMoved({
  params,
}: {
  params: Promise<{ partnerId: string; appId: string }>;
}) {
  const { partnerId, appId } = await params;
  permanentRedirect(developerPaths.appFunctionMonitoring(partnerId, appId));
});
