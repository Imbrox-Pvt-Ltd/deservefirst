/**
 * Web · app/dashboard/[orgId]/catalogs/new/page.tsx
 * Creating a catalog, at the platform's own create URL.
 * Layer: web.
 */

import { CatalogCreate } from '../../../../../components/CatalogCreate';
import { SectionNotAvailable } from '../../../../../components/SectionNotAvailable';
import { moduleIsOff } from '../../../../../lib/shell-modules';

export default async function NewCatalogPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  if (await moduleIsOff(orgId, 'catalogs')) return <SectionNotAvailable titleKey="nav.developer.catalogs" />;
  return <CatalogCreate orgId={orgId} />;
}
