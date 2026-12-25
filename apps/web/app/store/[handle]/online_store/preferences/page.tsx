/**
 * Web · app/store/[handle]/online_store/preferences/page.tsx
 * Online Store > Preferences.
 * Layer: web.
 */

import { ErrorState } from '../../../../../components/ErrorState';
import {
  OnlineStorePreferences,
  type OnlineStorePreferencesProps,
} from '../../../../../components/OnlineStorePreferences';
import { StoreAccess } from '../../../../../components/StoreAccess';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import { readStoreAccess } from '../../../../../lib/store-access';
import type { FileDto } from '../../../../../lib/types';

export default adminScreen('/store/:handle/online_store/preferences', keepOpen(async function OnlineStorePreferencesPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  try {
    const { data } = await apiFetch<OnlineStorePreferencesProps['preferences']>(
      '/storefront/preferences',
    );
    // Somebody who may not open the library can still edit the words.
    const files = await apiFetch<FileDto[]>('/files/files?status=ready&kind=image').catch(
      () => null,
    );
    const access = await readStoreAccess();
    return (
      <OnlineStorePreferences
        handle={handle}
        preferences={data}
        access={access ? <StoreAccess handle={handle} access={access} /> : null}
        images={(files?.data ?? [])
          .filter((file) => /^image\/(jpeg|png|gif|webp)$/i.test(file.mimeType))
          .map(({ id, name, url }) => ({ id, name, url }))}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.onlineStorePreferences"
        title="error.load"
        resource="error.resource.preferences"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
