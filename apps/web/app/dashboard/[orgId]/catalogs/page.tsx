/**
 * Web · app/dashboard/[orgId]/catalogs/page.tsx
 * Catalogs (gap B03-003 remainder).
 *
 * `developerPaths.catalogs` has named this URL since before anything served it.
 * Nothing here is built, and this page says so rather than leaving the contract
 * describing a screen that does not exist — the same failure `partnerPaths.root`
 * had in Batch 03, found only when somebody finally built a link to it.
 * Layer: web.
 */

import { DeveloperCatalogs } from '../../../../components/DeveloperCatalogs';

export default async function DeveloperCatalogsPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  return <DeveloperCatalogs orgId={orgId} />;
}
