/**
 * Web · app/store/[handle]/transfers/new/page.tsx
 * New Transfer. Locations are fetched here because the form cannot invent them —
 * a destination select with nothing in it is the honest state of a store that
 * has not set a location up yet, and the form says so.
 * Layer: web.
 */

import { CreateForm } from '../../../../../components/CreateForm';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import type { LocationDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/transfers/new', keepOpen(async function NewTransferPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  try {
    const locations = await apiFetch<LocationDto[]>('/inventory/locations/active');

    return (
      <CreateForm
        kind="transfer"
        handle={handle}
        sources={{
          locations: locations.data.map((location) => ({
            label: location.name,
            value: location.id,
          })),
        }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.transfers"
        title="error.load"
        resource="error.resource.locations"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
