/**
 * Web · app/dashboard/[orgId]/catalogs/new/page.tsx
 * Creating a catalog, at the platform's own create URL.
 * Layer: web.
 */

import { CatalogCreate } from '../../../../../components/CatalogCreate';

export default async function NewCatalogPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  return <CatalogCreate orgId={orgId} />;
}
