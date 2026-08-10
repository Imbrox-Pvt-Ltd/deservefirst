/**
 * Checkout · application/place.ts
 * Turning a checkout into an order and a payment.
 *
 * The one operation in the platform where several things must happen together
 * and none of them can be taken back cleanly: an order comes into existence, a
 * payment session opens against a provider, and a checkout stops being usable.
 * A customer who ends up with two orders, or with an order nobody is trying to
 * collect money for, has a worse day than one who sees an error.
 *
 * The order is therefore written FIRST, and the payment session second. That
 * ordering is deliberate and worth stating, because the intuitive one is
 * backwards:
 *
 *   · order first, payment fails → an unpaid order a merchant can see, chase
 *     and cancel. Recoverable by a human, and the customer can be told.
 *   · payment first, order fails → money moving against nothing. Nobody knows
 *     what it was for, and the customer has been charged for a purchase that
 *     does not exist.
 *
 * The first is a bad afternoon; the second is a refund nobody can explain. So
 * the record of the agreement is made durable before anybody is asked for money.
 * Layer: application.
 */

import {
  assertPlaceable,
  StaleQuoteError,
  type Checkout,
  type PlacementContext,
} from '../domain/checkout';
import type { CheckoutTotals } from '../domain/totals';

/** What the caller must supply to place — everything that touches the world. */
export interface PlacePorts {
  /** The rates and provider as they exist right now, for the staleness check. */
  readonly context: PlacementContext;
  /** Writes the order and returns it. Must be durable before this resolves. */
  readonly createOrder: (input: {
    readonly checkout: Checkout;
    readonly totals: CheckoutTotals;
  }) => Promise<{ readonly id: string; readonly reference: string }>;
  /**
   * Opens the payment session. For an offline method this touches no network —
   * see `payments/domain/offline.ts`.
   */
  readonly openSession: (input: {
    readonly orderId: string;
    readonly providerId: string;
    readonly amountMinor: number;
    readonly currency: string;
  }) => Promise<{ readonly id: string; readonly status: string }>;
  /** Marks the checkout placed so it cannot be used twice. */
  readonly markPlaced: (input: {
    readonly checkoutId: string;
    readonly orderId: string;
  }) => Promise<void>;
  /**
   * Takes one use of the discount code, or reports that there was none left.
   *
   * Absent when the store has no discounts module — a store without one simply
   * never has a live discount to claim.
   */
  readonly claimDiscount?: (input: {
    readonly discountId: string;
    readonly code: string;
  }) => Promise<boolean>;
  /** Gives a claim back when the order it was taken for never came to exist. */
  readonly releaseDiscount?: (input: { readonly discountId: string }) => Promise<void>;
  /**
   * Takes the money off the gift card, or reports that the balance moved.
   *
   * Absent when the store has no gift-cards module, exactly as the discount
   * ports are.
   */
  readonly redeemGiftCard?: (input: {
    readonly cardId: string;
    readonly amountMinor: number;
  }) => Promise<boolean>;
  /** Puts a redemption back when the order it paid for never came to exist. */
  readonly refundGiftCard?: (input: {
    readonly cardId: string;
    readonly amountMinor: number;
  }) => Promise<void>;
  readonly log?: (message: string, detail: Record<string, unknown>) => void;
}

export interface PlacedOrder {
  readonly orderId: string;
  readonly reference: string;
  readonly paymentSessionId: string | null;
  readonly paymentStatus: string;
}

/**
 * Places a checkout.
 *
 * Throws before anything is written if the checkout is not placeable or its
 * quote has gone stale — `assertPlaceable` is the whole gate, and it runs
 * against the live world rather than what the customer was told earlier.
 */
export async function place(checkout: Checkout, ports: PlacePorts): Promise<PlacedOrder> {
  // Everything that can refuse, refuses here — before a row exists.
  const totals = assertPlaceable(checkout, ports.context);

  /**
   * The discount is claimed BEFORE the order, and that ordering is the opposite
   * of the payment's for a reason worth stating.
   *
   * A limit is the merchant's instruction about how much they are willing to
   * give away. Counting after the order would make it advisory: two customers
   * placing at once both pass the check, both get the discount, and the
   * last-of-ten code has been used eleven times — money given away that nobody
   * authorised. Claiming first makes the database the arbiter, and the worst
   * case flips to the harmless direction: a claim taken for an order that then
   * fails to write leaves the code one use short, which the release below gives
   * back and which a merchant can fix by raising the limit.
   *
   * Under-available by one is a support question. Over-redeemed is a cost.
   */
  const live = ports.context.discount;
  const claimed = Boolean(live && ports.claimDiscount);

  if (live && ports.claimDiscount) {
    const ok = await ports.claimDiscount({ discountId: live.id, code: live.code });
    if (!ok) {
      /**
       * Somebody else took the last use between the page being rendered and
       * this button being pressed. The shopper is sent back to a fresh quote
       * rather than charged a total the code no longer supports.
       */
      throw new StaleQuoteError(
        'discount',
        'That discount code has just been used up. Please review your order before paying.',
      );
    }
  }

  /**
   * The gift card is spent before the order too, and for a stronger version of
   * the discount's reason.
   *
   * A discount limit is the merchant's generosity running out. A gift card is
   * money somebody already paid for, and two checkouts spending the same £50
   * card at once would let £100 of goods leave for £50 — the shop is simply
   * short. The deduct is conditional in the database (`balance >= amount`), so
   * exactly one of two concurrent redemptions wins and the loser is told.
   *
   * The failure direction is the harmless one, as above: a card debited for an
   * order that then fails to write is refunded below, and a refund that itself
   * fails leaves a balance a merchant can restore — where the other ordering
   * leaves goods gone and no money.
   */
  const liveCard = ports.context.giftCard;
  const redeemed = Boolean(liveCard && ports.redeemGiftCard);

  if (liveCard && ports.redeemGiftCard) {
    const paid = await ports.redeemGiftCard({
      cardId: liveCard.cardId,
      amountMinor: liveCard.amountMinor,
    });
    if (!paid) {
      /**
       * The balance moved between the page and the button — another tab, or
       * somebody else holding the same code. Sent back to a fresh quote rather
       * than charged a total the card no longer covers.
       */
      throw new StaleQuoteError(
        'gift_card',
        'That gift card no longer has enough balance for this order. Please review it before paying.',
      );
    }
  }

  /** Undoes whatever this placement took, in the reverse of the order it took it. */
  const giveBack = async () => {
    if (redeemed && liveCard && ports.refundGiftCard) {
      try {
        await ports.refundGiftCard({
          cardId: liveCard.cardId,
          amountMinor: liveCard.amountMinor,
        });
      } catch (refundError) {
        ports.log?.('a gift card could not be refunded after the order failed', {
          cardId: liveCard.cardId,
          reason: refundError instanceof Error ? refundError.message : String(refundError),
        });
      }
    }
    if (claimed && live && ports.releaseDiscount) {
      try {
        await ports.releaseDiscount({ discountId: live.id });
      } catch (releaseError) {
        ports.log?.('a discount claim could not be given back after the order failed', {
          code: live.code,
          reason: releaseError instanceof Error ? releaseError.message : String(releaseError),
        });
      }
    }
  };

  let order: { readonly id: string; readonly reference: string };
  try {
    order = await ports.createOrder({ checkout, totals });
  } catch (error) {
    /**
     * The order never existed, so neither should the redemption.
     *
     * Best-effort and guarded in the database at zero: the release is a
     * decrement matching this claim's increment, so concurrent claims and
     * releases still net out. A release that itself fails is logged rather than
     * masking the error the customer is actually waiting on.
     */
    await giveBack();
    throw error;
  }

  /**
   * The checkout is closed as soon as the order exists.
   *
   * Before the payment session, not after: a customer who double-submits while
   * a provider is slow would otherwise get two orders, and two orders is worse
   * than a payment that has to be retried against one.
   */
  await ports.markPlaced({ checkoutId: checkout.id, orderId: order.id });

  try {
    const session = await ports.openSession({
      orderId: order.id,
      providerId: checkout.paymentProviderId as string,
      /**
       * What is left AFTER the gift card, not the order's total.
       *
       * A provider is asked to take what is still owed. Charging the full total
       * beside a card that has already been debited would take the money twice
       * — once from the card and once from the customer.
       */
      amountMinor: totals.amountDueMinor,
      currency: totals.currency,
    });

    return {
      orderId: order.id,
      reference: order.reference,
      paymentSessionId: session.id,
      paymentStatus: session.status,
    };
  } catch (error) {
    /**
     * The order stands.
     *
     * Deleting it would destroy the only record that the customer agreed to
     * this, at the moment we are least sure what happened — the provider may
     * have taken the money and failed to tell us. An unpaid order is visible,
     * chaseable and cancellable by a human; a deleted one is not.
     */
    ports.log?.('payment session could not be opened; the order stands unpaid', {
      orderId: order.id,
      reference: order.reference,
      reason: error instanceof Error ? error.message : String(error),
    });

    return {
      orderId: order.id,
      reference: order.reference,
      paymentSessionId: null,
      paymentStatus: 'unpaid',
    };
  }
}
