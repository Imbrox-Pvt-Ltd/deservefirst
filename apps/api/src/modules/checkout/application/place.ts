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

  const order = await ports.createOrder({ checkout, totals });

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
      amountMinor: totals.totalMinor,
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
