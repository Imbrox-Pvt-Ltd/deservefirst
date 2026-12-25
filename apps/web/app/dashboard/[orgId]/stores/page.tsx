/**
 * Web · app/dashboard/[orgId]/stores/page.tsx
 * The Dev Dashboard's stores surface (gap B03-002).
 *
 * The reference product splits this list into three, and the split is not
 * cosmetic — each tab is a different relationship with a store. A store you
 * BUILT is yours until you hand it over; a store you are HANDING OVER is
 * mid-transfer; a store a merchant let you into is theirs and always was.
 * Showing them in one list is what made "which of these can I actually touch"
 * a question you had to answer by reading each row.
 *
 * The tab lives in `store_type`, not in component state, so a tab is a
 * destination: linkable, reloadable, and the thing the browser back button
 * returns you to. `developerPaths.stores(org, tab)` builds exactly this URL, so
 * the link and the screen cannot disagree about the spelling.
 * Layer: web.
 */

import { DEV_STORE_TABS, type DevStoreTab } from '@deservefirst/contracts';

import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { currentSession } from '../../../../lib/stores';
import { DeveloperStores } from '../../../../components/DeveloperStores';
import { ErrorState } from '../../../../components/ErrorState';
import type { PartnerStoreDto, PartnerSummaryDto } from '../../../../lib/types';

const isTab = (value: unknown): value is DevStoreTab =>
  typeof value === 'string' && (DEV_STORE_TABS as readonly string[]).includes(value);

export default adminScreen('/dashboard/:orgId/stores', keepOpen(async function DeveloperStoresPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgId } = await params;
  const requested = (await searchParams).store_type;

  // An unknown tab falls back rather than rendering nothing: a stale or
  // hand-typed link should land somewhere real.
  const tab: DevStoreTab = isTab(requested) ? requested : 'dev';

  let stores: PartnerStoreDto[] = [];
  let canRequest = false;

  try {
    stores = (await apiFetch<PartnerStoreDto[]>(`/partners/${orgId}/stores`)).data;
    const partners = (await apiFetch<PartnerSummaryDto[]>('/partners')).data;
    // Members may look; creating a store is an admin's call — the same
    // rule the partner surface applies, read from the same place.
    const role = partners.find((partner) => partner.id === orgId)?.role;
    canRequest = role === 'owner' || role === 'admin';
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.developer.stores"
        title="error.load"
        resource="error.resource.stores"
        {...refusal(error)}
      />
    );
  }

  const open = (await currentSession())?.stores.map((store) => store.handle) ?? [];
  return (
    <DeveloperStores orgId={orgId} tab={tab} stores={stores} open={open} canRequest={canRequest} />
  );
}));
