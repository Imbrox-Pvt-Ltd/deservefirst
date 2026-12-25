/**
 * Web · app/store/[handle]/discounts/page.tsx
 * Discount codes, at the reference admin's own URL.
 * Layer: web.
 */

import { DiscountsList, type DiscountDto } from '../../../../components/DiscountsList';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { currentSession } from '../../../../lib/stores';

export default adminScreen('/store/:handle/discounts', keepOpen(async function DiscountsPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  try {
    const session = await currentSession();
    const response = await apiFetch<DiscountDto[]>('/discounts');

    /**
     * The store's own currency, for the amount field and the labels.
     *
     * Read from the store profile rather than assumed: a fixed discount is
     * created in the currency the shop trades in, and guessing USD would make
     * every fixed code in an INR store wrong by a factor nobody would notice
     * until a checkout refused it.
     */
    const currency = await apiFetch<{ baseCurrency?: string }>('/auth/store-profile')
      .then((profile) => profile.data.baseCurrency ?? 'USD')
      .catch(() => 'USD');

    return (
      <DiscountsList
        handle={handle}
        discounts={response.data}
        storeCurrency={currency}
        canManage={session?.permissions.includes('discounts.manage') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.discounts"
        title="error.load"
        resource="error.resource.discounts"
        {...refusal(error)}
      />
    );
  }
}));
