/**
 * Web · app/store/[handle]/products/inventory/page.tsx
 * Stock by location, at the reference admin's own URL.
 *
 * This path sits inside `/products/[id]`, which catalog owns. The precedence is
 * declared in the inventory manifest (`shadows`), and the App Router resolves
 * static segments before dynamic ones — so "inventory" reaches this screen
 * rather than being read as a product id.
 * Layer: web.
 */

import { InventoryList } from '../../../../../components/InventoryList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import { listQueryFrom } from '../../../../../lib/stores';
import type { InventoryLevelDto, LocationDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/products/inventory', keepOpen(async function InventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const search = await searchParams;

  const query = listQueryFrom(search);
  const locationId = query.get('location_id');
  query.delete('location_id');

  /**
   * The location is a REAL filter, applied by the API.
   *
   * It used to be described here as "a screen concern, not a list filter the
   * API knows about", and the component filtered the rows it had already been
   * given. `locationId` is declared filterable on the resource, so that was
   * never true — and it meant the picker narrowed only what happened to be on
   * this page. With more stock than one page holds, choosing a location would
   * have shown "nothing here" for a location that has plenty (§3.10).
   */
  if (locationId) {
    const existing = query.get('query');
    query.set('query', existing ? `${existing} locationId:${locationId}` : `locationId:${locationId}`);
  }

  try {
    const [locations, levels] = await Promise.all([
      apiFetch<LocationDto[]>('/inventory/locations/active'),
      apiFetch<Omit<InventoryLevelDto, 'available'>[]>(
        withSearch('/inventory/inventory', query),
      ),
    ]);

    // The list surface projects declared fields, and `available` is derived
    // rather than stored — a stored copy is one more thing that can disagree
    // with the numbers it comes from. It is computed here, once, on the way in.
    const withAvailable: InventoryLevelDto[] = levels.data.map((level) => ({
      ...level,
      available: Math.max(0, level.onHand - level.committed),
    }));

    return (
      <InventoryList
        handle={handle}
        locations={locations.data}
        levels={withAvailable}
        locationId={locationId}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.inventory"
        title="error.load"
        resource="error.resource.inventory"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
