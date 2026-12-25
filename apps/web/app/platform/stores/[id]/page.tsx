/**
 * Web · app/platform/stores/[id]/page.tsx
 * One store, as an operator sees it.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PlatformStoreDetail } from '../../../../components/platform/PlatformStoreDetail';
import { StoreNotFound } from '../../../../components/platform/StoreNotFound';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { inOperatorsWords } from '../../../../lib/module-names';
import { formatMoment, type PlatformStoreDetailDto } from '../../../../lib/platform-tenancy';
import { translatorFor } from '../../../../lib/server-translate';
import { currentSession } from '../../../../lib/stores';
import { formatMerchantDate } from '../../../format-merchant-date';

export default adminScreen('/platform/stores/:id', keepOpen(async function PlatformStorePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const [{ data }, session] = await Promise.all([
      apiFetch<PlatformStoreDetailDto>(`/platform/stores/${encodeURIComponent(id)}`),
      currentSession(),
    ]);
    const locale = session?.locale ?? 'en';
    return (
      <PlatformStoreDetail
        canManage={session?.permissions.includes('platform.stores.manage') ?? false}
        canRelease={session?.permissions.includes('platform.modules.manage') ?? false}
        store={{
          ...data,
          modules: inOperatorsWords(data.modules, translatorFor(locale)),
          createdAt: formatMerchantDate(data.createdAt, locale) ?? '',
          history: data.history.map((entry) => ({ ...entry, at: formatMoment(entry.at, locale) })),
        }}
      />
    );
  } catch (error) {
    if (isNotFound(error)) return <StoreNotFound />;
    return (
      <ErrorState
        pageTitle="platform.stores.title"
        title="error.load"
        resource="platform.stores.this"
        {...refusal(error)}
        hint="error.hint.temporary"
        backUrl="/platform/stores"
      />
    );
  }
}));
