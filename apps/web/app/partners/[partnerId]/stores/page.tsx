/**
 * Web · app/partners/[partnerId]/stores/page.tsx
 * The old home of the stores list, kept as a redirect.
 *
 * Stores moved to the Dev Dashboard (gap B03-002): building is the developer's
 * surface, while the partner organisation keeps distribution, listings and
 * payouts. Two stores lists, one on each surface, would be two things to keep
 * in step and one of them always stale — so this is a redirect rather than a
 * second screen.
 *
 * The path is not deleted, because it is a bookmark somebody already has.
 * Layer: web.
 */

import { permanentRedirect } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { adminScreen } from '../../../../lib/admin-screen';

export default adminScreen('/partners/:partnerId/stores', async function PartnerStoresMoved({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  const { partnerId } = await params;
  // The organisation behind a Dev Dashboard is the partner somebody works for,
  // so the id carries across unchanged.
  permanentRedirect(developerPaths.stores(partnerId));
});
