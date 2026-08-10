/**
 * Orders · domain/order.ts
 * What was bought, at what price, by whom — as a record of the past.
 *
 * An order is the first thing in this platform that is deliberately NOT kept up
 * to date. A product's price changes and its page changes with it; an order's
 * price does not, because an order is not a description of a product — it is a
 * record of an agreement that already happened. The numbers on it are what the
 * customer saw and consented to, and a merchant defending a charge, a refund or
 * a tax return needs them to be exactly that.
 *
 * So the lines are copies, not references. A variant id is kept so somebody can
 * find the product, but the title and the price are frozen at placement. If the
 * merchant renames it tomorrow, the order still says what the customer bought.
 *
 * Payment and fulfilment are tracked separately and neither implies the other.
 * Cash on delivery ships unpaid; a pre-order is paid and unshipped. Collapsing
 * them into one status would make both of those unrepresentable, and they are
 * the two most common things a small shop does.
 * Layer: domain (pure).
 */

/** What a customer bought, as it was described to them. */
export interface OrderLine {
  readonly variantId: string;
  readonly productId: string;
  /** Frozen at placement — see the file note. */
  readonly title: string;
  readonly sku: string | null;
  readonly quantity: number;
  readonly unitPriceMinor: number;
}

/**
 * What has happened to the money.
 *
 * No `refunded` yet, deliberately. Refunds are Phase 3 (§25, ADR 0004), so
 * nothing in this phase can produce that state — and a status the platform
 * declares but can never reach is a promise it does not keep. It arrives with
 * the refund flow that sets it.
 */
export const PAYMENT_STATUS = {
  unpaid: 'unpaid',
  pending: 'pending',
  paid: 'paid',
  failed: 'failed',
} as const;

export type PaymentStatus = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS];

/** Every payment status, in the order money moves through them. */
export const PAYMENT_STATUSES: readonly PaymentStatus[] = Object.values(PAYMENT_STATUS);

/**
 * How much of the order has shipped.
 *
 * **B28-STD-001's shape, one aggregate over** — found by sweeping for status
 * literals after the Request vocabulary was closed, and migrated on touch
 * (§4.7 / R31). The four values were written out three times: here, in the
 * manifest, and in the contract. `cancelled` appearing in both this list and
 * the Request's is exactly why these are per-aggregate consts and not one
 * platform-wide enum — the word is shared and the meaning is not.
 */
export const FULFILMENT_STATUS = {
  unfulfilled: 'unfulfilled',
  partial: 'partial',
  fulfilled: 'fulfilled',
  cancelled: 'cancelled',
} as const;

export type FulfilmentStatus = (typeof FULFILMENT_STATUS)[keyof typeof FULFILMENT_STATUS];

export const FULFILMENT_STATUSES: readonly FulfilmentStatus[] = Object.values(FULFILMENT_STATUS);

export interface OrderAddress {
  readonly name: string;
  readonly line1: string;
  readonly line2: string | null;
  readonly city: string;
  readonly postalCode: string;
  readonly countryCode: string;
  readonly phone: string | null;
}

export interface Order {
  readonly id: string;
  /** What a customer quotes on the phone. Sequential per store. */
  readonly reference: string;
  readonly customerId: string | null;
  readonly email: string;
  readonly currency: string;
  readonly lines: readonly OrderLine[];
  readonly shippingAddress: OrderAddress;
  /** The delivery method as quoted, by code and by price. */
  readonly shippingCode: string;
  readonly shippingName: string;
  readonly subtotalMinor: number;
  readonly shippingMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  /** Who worked the tax out, kept because a figure nobody can attribute is one nobody can defend. */
  readonly taxSource: string;
  readonly paymentStatus: PaymentStatus;
  readonly fulfilmentStatus: FulfilmentStatus;
  readonly placedAt: Date;
  readonly version: number;
}

export class OrderInvalidError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`${field} ${detail}`);
    this.name = 'OrderInvalidError';
  }
}

/**
 * The reference a customer reads out.
 *
 * Sequential and prefixed rather than random: somebody reading it over a bad
 * phone line needs it short. A UUID is not.
 *
 * It is NOT a sort key. As strings, `ORD-10000` sorts before `ORD-9999`, so
 * padding orders references only while they are the same length — `placedAt` is
 * the sortable column and is indexed for it.
 */
export function buildOrderReference(prefix: string, sequence: number): string {
  return `${prefix}${String(sequence).padStart(4, '0')}`;
}

/**
 * Checks an order before it is stored.
 *
 * The arithmetic is re-verified here even though the checkout already computed
 * it. That is not distrust of the caller — it is that this is the last place
 * the numbers exist before they become a permanent record, and a total that
 * does not equal its parts is a discrepancy nobody will find until a customer
 * disputes a charge.
 */
export function assertOrderValid(order: Order): void {
  if (order.lines.length === 0) {
    throw new OrderInvalidError('lines', 'cannot be empty — an order with nothing in it is not one.');
  }

  if (order.email.trim() === '') {
    throw new OrderInvalidError('email', 'is required — an order nobody can be told about is not one.');
  }

  for (const amount of [order.subtotalMinor, order.shippingMinor, order.taxMinor, order.totalMinor]) {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new OrderInvalidError('totals', 'must be whole, non-negative minor units.');
    }
  }

  const lineSum = order.lines.reduce(
    (total, line) => total + line.unitPriceMinor * line.quantity,
    0,
  );

  if (lineSum !== order.subtotalMinor) {
    throw new OrderInvalidError(
      'subtotal',
      `is ${order.subtotalMinor} but the lines add up to ${lineSum}.`,
    );
  }

  const expected = order.subtotalMinor + order.shippingMinor + order.taxMinor;
  if (expected !== order.totalMinor) {
    throw new OrderInvalidError(
      'total',
      `is ${order.totalMinor} but its parts add up to ${expected}.`,
    );
  }

  /**
   * The tax source is required even when the tax is zero.
   *
   * "Zero because a provider calculated zero" and "zero because nobody looked"
   * are the same number and completely different facts, and only one of them
   * can be defended to an auditor.
   */
  if (order.taxSource.trim() === '') {
    throw new OrderInvalidError('taxSource', 'is required — an unattributable tax figure cannot be defended.');
  }
}

/**
 * What a payment session's outcome means for the order.
 *
 * Deliberately a total function over the session states rather than a lookup
 * with a default: a new session state added later should fail to compile here
 * rather than silently mean "unpaid", which would be an order a merchant
 * believes is unpaid while the money has arrived.
 */
export function paymentStatusFor(
  session: 'open' | 'redirected' | 'pending' | 'resolved' | 'rejected' | 'expired',
): PaymentStatus {
  switch (session) {
    case 'resolved':
      return 'paid';
    /**
     * `pending` is its own status, not "unpaid".
     *
     * Cash on delivery and bank transfer both live here. A merchant deciding
     * what to ship needs to tell "the customer has committed and will pay on
     * delivery" from "nobody has paid and nobody has promised to" — those are
     * different decisions about whether to put a parcel on a van.
     */
    case 'pending':
      return 'pending';
    case 'rejected':
    case 'expired':
      return 'failed';
    case 'open':
    case 'redirected':
      return 'unpaid';
  }
}
