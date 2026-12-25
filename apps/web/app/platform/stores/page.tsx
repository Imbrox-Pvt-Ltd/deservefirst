/**
 * Web · app/platform/stores/page.tsx
 * The operator's list of stores.
 * Layer: web.
 */

import { ErrorState } from '../../../components/ErrorState';
import { PlatformStores } from '../../../components/platform/PlatformStores';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal, withSearch } from '../../../lib/api';
import { connectionOf, type PlatformStoreDto } from '../../../lib/platform-tenancy';
import { currentSession, listQueryFrom } from '../../../lib/stores';
import { withMerchantDates } from '../../format-merchant-date';

export default adminScreen('/platform/stores', async function PlatformStoresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  try {
    const [response, session] = await Promise.all([
      apiFetch<PlatformStoreDto[]>(withSearch('/platform/stores', listQueryFrom(await searchParams))),
      currentSession(),
    ]);
    const connection = connectionOf(response);
    const nodes = withMerchantDates(
      connection.nodes.map((row) => ({ ...row })),
      'createdAt',
      session?.locale ?? 'en',
    );
    return (
      <PlatformStores
        connection={{ ...connection, nodes }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="platform.stores.title"
        title="error.load"
        resource="error.resource.stores"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
