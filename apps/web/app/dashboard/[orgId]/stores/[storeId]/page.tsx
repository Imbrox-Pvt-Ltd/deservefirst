/**
 * Web · app/dashboard/[orgId]/stores/[storeId]/page.tsx
 * One store on an organization’s list: where it is, whom it belongs to, and
 * which of their apps it has.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../components/ErrorState';
import { DeveloperStore } from '../../../../../components/developer/DeveloperStore';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { seatMay } from '../../../../../lib/developer-seat';
import { countriesByName } from '../../../../../lib/partner-profile';
import type { PartnerStoreDetailDto, PermissionDto } from '../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/stores/:storeId', async function DeveloperStorePage({
  params,
}: {
  params: Promise<{ orgId: string; storeId: string }>;
}) {
  const { orgId, storeId } = await params;

  try {
    const organization = `/partners/${encodeURIComponent(orgId)}`;
    const [{ data: store }, { data: words }, canAsk, countries] = await Promise.all([
      apiFetch<PartnerStoreDetailDto>(`${organization}/stores/${encodeURIComponent(storeId)}`),
      apiFetch<PermissionDto[]>(`${organization}/requestable-permissions`),
      seatMay(orgId, 'partner.stores.request'),
      countriesByName(),
    ]);
    const country = countries.find(({ value }) => value === store.country)?.label ?? store.country;
    return <DeveloperStore orgId={orgId} store={store} country={country} words={words} canAsk={canAsk} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.developer.stores"
        title="error.load"
        resource="error.resource.stores"
        {...refusal(error)}
      />
    );
  }
});
