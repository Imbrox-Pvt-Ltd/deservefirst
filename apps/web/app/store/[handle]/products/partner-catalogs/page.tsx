/**
 * Web · app/store/[handle]/products/partner-catalogs/page.tsx
 * The merchant's side of a partner catalog.
 * Layer: web.
 */

import { PartnerCatalogs, type AvailableCatalogDto } from '../../../../../components/PartnerCatalogs';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import { currentSession } from '../../../../../lib/stores';

export default adminScreen('/store/:handle/products/partner-catalogs', async function PartnerCatalogsPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  try {
    const available = await apiFetch<AvailableCatalogDto[]>('/catalogs/available');
    const session = await currentSession();

    return (
      <PartnerCatalogs
        handle={handle}
        catalogs={available.data}
        // Importing writes products, so it takes the permission that writes them.
        canImport={(session?.permissions ?? []).includes('catalog.write')}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.partnerCatalogs"
        title="error.load"
        resource="error.resource.partnerCatalogs"
        {...refusal(error)}
      />
    );
  }
});
