/**
 * Web · app/store/[handle]/gift_cards/page.tsx
 * Gift cards, at the reference admin's own URL.
 *
 * The path is `gift_cards` with an underscore because that is the address the
 * reference uses and the one `storePaths.giftCards` has pointed at since the
 * navigation was written — a link that has been drawn on the store rail, and
 * marked unavailable, for every batch until this one.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { GiftCardsList, type GiftCardDto } from '../../../../components/GiftCardsList';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { currentSession } from '../../../../lib/stores';

export default adminScreen('/store/:handle/gift_cards', keepOpen(async function GiftCardsPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  try {
    const session = await currentSession();
    const response = await apiFetch<GiftCardDto[]>('/gift-cards');

    /**
     * The store's own currency, for the amount field.
     *
     * Read rather than assumed, for the reason the discounts screen reads it: a
     * card is issued in the currency the shop trades in, and a card that says
     * USD in an INR store is money nobody can spend.
     */
    const currency = await apiFetch<{ baseCurrency?: string }>('/auth/store-profile')
      .then((profile) => profile.data.baseCurrency ?? 'USD')
      .catch(() => 'USD');

    return (
      <GiftCardsList
        handle={handle}
        cards={response.data}
        storeCurrency={currency}
        canManage={session?.permissions.includes('giftCards.manage') ?? false}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.giftCards"
        title="error.load"
        resource="error.resource.giftCards"
        {...refusal(error)}
      />
    );
  }
}));
