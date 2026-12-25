/**
 * Web · app/partners/[partnerId]/apps/page.tsx
 * The old home of the apps list, kept as a redirect.
 *
 * Apps followed Stores to the Dev Dashboard (gaps B03-003 / B03-005): ADR 0001
 * D9 puts BUILDING on the developer's surface, and an app is something you
 * build. Two apps lists, one on each surface, would be two things to keep in
 * step and one of them always stale — which is precisely what this batch found
 * after adding the second one.
 *
 * The path is not deleted, because it is a bookmark somebody already has and
 * because the reference keeps an App distribution row on the partner rail. That
 * row now points straight at the Dev Dashboard, so it lands where the product
 * actually is rather than bouncing.
 * Layer: web.
 */

import { permanentRedirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { adminScreen } from '../../../../lib/admin-screen';

export default adminScreen('/partners/:partnerId/apps', async function PartnerAppsMoved({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  permanentRedirect(developerPaths.apps(partnerId));
});
