/**
 * Checkout · domain/checkout.ts
 * The last thing between a basket and a payment.
 *
 * A checkout gathers four decisions — what, where, how it travels, how it is
 * paid — and refuses to become an order until all four are answered. It exists
 * as its own aggregate rather than as fields on a cart because the moment of
 * placing has to be atomic against a changing world: prices move, stock runs
 * out, a merchant deletes a shipping rate, an app is uninstalled. A basket that
 * gradually accumulates a payment method has no such moment.
 *
 * Two rules shape everything here.
 *
 * **Nothing is charged on a stale quote.** A rate chosen twenty minutes ago is
 * a price the merchant may no longer offer, and a payment provider that has
 * since been deactivated cannot take money. Both are re-checked at placement
 * against the live world, not trusted because they were valid when picked.
 *
 * **What is missing is named, never counted.** `readyToPlace` returns the list
 * of unanswered questions rather than a boolean, because the customer is
 * standing in front of a button that will not work and needs to be told which
 * field to fill in — not that "the form is incomplete".
 * Layer: domain (pure).
 */

import { supports, type ProviderRegistration } from '../../payments/contracts';

import { totalsFor, type CheckoutLine, type CheckoutTotals, type TaxState } from './totals';

export type CheckoutStatus = 'open' | 'placed' | 'abandoned' | 'expired';

export interface ShippingAddress {
  readonly name: string;
  readonly line1: string;
  readonly line2?: string | null;
  readonly city: string;
  readonly postalCode: string;
  readonly countryCode: string;
  readonly phone?: string | null;
}

/** The rate the customer picked, as it was quoted to them. */
export interface ChosenRate {
  readonly code: string;
  readonly name: string;
  readonly totalMinor: number;
  /** Collection needs a number to ring; delivery does not. */
  readonly phoneRequired: boolean;
}

export interface Checkout {
  readonly id: string;
  readonly status: CheckoutStatus;
  readonly currency: string;
  readonly lines: readonly CheckoutLine[];
  readonly email: string | null;
  readonly shippingAddress: ShippingAddress | null;
  readonly chosenRate: ChosenRate | null;
  readonly paymentProviderId: string | null;
  readonly tax: TaxState;
  /** A code the shopper applied, and what it took off THIS basket. */
  readonly discount: { readonly code: string; readonly amountMinor: number } | null;
  /**
   * A gift card the shopper applied, and what it will pay towards THIS order.
   *
   * The id is stored alongside the amount because redeeming needs the card and
   * the shopper only ever gives a code — and a code is not something to keep,
   * so the quote resolves it once and this holds the reference. `lastFour` is
   * what the page shows back: enough to recognise the card, useless to anyone
   * who reads it.
   */
  readonly giftCard: {
    readonly cardId: string;
    readonly lastFour: string;
    readonly amountMinor: number;
  } | null;
}

/** Everything still unanswered, in the order a customer is asked. */
export type MissingPiece =
  | 'lines'
  | 'email'
  | 'shipping_address'
  | 'phone'
  | 'shipping_rate'
  | 'tax'
  | 'payment_method';

/**
 * What is still needed before this can be placed.
 *
 * Empty means ready. The order matches the order a checkout asks for things, so
 * a caller showing only the first is showing the right one.
 */
export function readyToPlace(checkout: Checkout): readonly MissingPiece[] {
  const missing: MissingPiece[] = [];

  if (checkout.lines.length === 0) missing.push('lines');
  if (!checkout.email || checkout.email.trim() === '') missing.push('email');

  const address = checkout.shippingAddress;
  if (!address || !isAddressComplete(address)) missing.push('shipping_address');

  if (!checkout.chosenRate) {
    missing.push('shipping_rate');
  } else if (checkout.chosenRate.phoneRequired && !hasPhone(checkout, address)) {
    /**
     * Asked for only when the chosen method needs it.
     *
     * Collection means somebody rings to say the order is ready. Demanding a
     * phone number for every delivery would be collecting personal data with no
     * use for it, which is both rude and a liability.
     */
    missing.push('phone');
  }

  if (!checkout.tax.determined) missing.push('tax');
  if (!checkout.paymentProviderId) missing.push('payment_method');

  return missing;
}

function hasPhone(checkout: Checkout, address: ShippingAddress | null): boolean {
  return Boolean((address?.phone ?? '').trim());
}

function isAddressComplete(address: ShippingAddress): boolean {
  /**
   * Deliberately not validating postcode FORMAT.
   *
   * Formats differ by country, several countries have none at all, and a
   * regular expression that is wrong about somebody's address stops them
   * buying. Requiring the field to be filled in is ours; deciding whether it is
   * deliverable is the carrier's.
   */
  return (
    address.name.trim() !== '' &&
    address.line1.trim() !== '' &&
    address.city.trim() !== '' &&
    /^[A-Za-z]{2}$/.test(address.countryCode.trim())
  );
}

export class CheckoutNotPlaceableError extends Error {
  readonly status = 422;
  constructor(readonly missing: readonly MissingPiece[]) {
    super(`This checkout is not ready: ${missing.join(', ')}.`);
    this.name = 'CheckoutNotPlaceableError';
  }
}

export class StaleQuoteError extends Error {
  readonly status = 409;
  constructor(
    readonly what: 'shipping_rate' | 'payment_method' | 'discount' | 'gift_card',
    detail: string,
  ) {
    super(detail);
    this.name = 'StaleQuoteError';
  }
}

/**
 * The live world at the moment of placing.
 *
 * Passed in rather than read from the checkout, because the whole point is that
 * these may have changed since the customer chose.
 */
export interface PlacementContext {
  /** The rates the store would quote for this checkout right now. */
  readonly availableRates: readonly { code: string; totalMinor: number }[];
  /** The provider the customer chose, as it exists right now. */
  readonly provider: ProviderRegistration | null;
  /**
   * The code the customer applied, re-asked right now — or null if it no longer
   * applies (paused, expired, used up) or there was never one.
   *
   * Required rather than optional, and that is the point. When this was absent
   * the discount on the checkout was simply not passed to `totalsFor`, so a
   * shopper saw a reduced total on the page and was charged the full one. An
   * optional field would let the next caller make the same mistake silently;
   * a required one makes the compiler ask the question.
   */
  readonly discount: LiveDiscount | null;
  /**
   * The gift card re-quoted right now, or null if it no longer pays anything.
   *
   * Required for the same reason `discount` is: an optional field is one the
   * next caller forgets, and forgetting this one means charging a payment
   * provider for an amount the page said a card would cover.
   */
  readonly giftCard: LiveGiftCard | null;
}

/** A discount as it stands at the moment of placing, not as it was quoted. */
export interface LiveDiscount {
  readonly id: string;
  readonly code: string;
  readonly amountMinor: number;
}

/** A gift card as it stands at the moment of placing, not as it was quoted. */
export interface LiveGiftCard {
  readonly cardId: string;
  readonly amountMinor: number;
}

/**
 * Whether this checkout may become an order, and what it will cost.
 *
 * Throws rather than returning a verdict, because every caller of this is about
 * to take money and the failure paths are not ones to fall through.
 */
export function assertPlaceable(
  checkout: Checkout,
  context: PlacementContext,
): CheckoutTotals {
  if (checkout.status !== 'open') {
    throw new StaleQuoteError('shipping_rate', `This checkout is already ${checkout.status}.`);
  }

  const missing = readyToPlace(checkout);
  if (missing.length > 0) throw new CheckoutNotPlaceableError(missing);

  const chosen = checkout.chosenRate as ChosenRate;
  const live = context.availableRates.find((rate) => rate.code === chosen.code);

  /**
   * The rate must still exist AND still cost what it did.
   *
   * Matching on the code alone would let a merchant's price change apply
   * silently to a customer who was quoted the old one — they would be charged a
   * number they never saw. Refusing sends them back to a fresh quote, which is
   * the only honest option.
   */
  if (!live) {
    throw new StaleQuoteError(
      'shipping_rate',
      'That delivery method is no longer available. Please choose again.',
    );
  }

  if (live.totalMinor !== chosen.totalMinor) {
    throw new StaleQuoteError(
      'shipping_rate',
      'The price of that delivery method has changed. Please review it before paying.',
    );
  }

  const provider = context.provider;
  if (!provider || provider.id !== checkout.paymentProviderId) {
    throw new StaleQuoteError(
      'payment_method',
      'That payment method is no longer available. Please choose again.',
    );
  }

  /**
   * Re-asked, not remembered.
   *
   * A provider is deactivated, or stops taking a currency, between the customer
   * choosing it and pressing pay. Trusting the earlier answer would open a
   * session against a provider that cannot complete it — and the customer finds
   * out after committing.
   */
  const usable = supports(provider, {
    currency: checkout.currency,
    country: checkout.shippingAddress?.countryCode ?? null,
  });

  if (!usable.ok) {
    throw new StaleQuoteError(
      'payment_method',
      'That payment method cannot be used for this order. Please choose again.',
    );
  }

  /**
   * The discount is re-asked too, for the reason the rate is.
   *
   * A code the shopper applied twenty minutes ago may since have been paused,
   * expired, or used up by somebody else — and a percentage is a rule against a
   * basket, so it moves when the basket does. Honouring the amount that was
   * quoted would let an order be discounted by a code that no longer allows it.
   */
  if (checkout.discount) {
    // Named apart from the delivery `live` above rather than shadowing it —
    // two different things being re-asked, and a reader should not have to
    // work out which one a bare `live` means.
    const liveDiscount = context.discount;

    if (!liveDiscount || liveDiscount.code !== checkout.discount.code) {
      throw new StaleQuoteError(
        'discount',
        'That discount code no longer applies to this order. Please review it before paying.',
      );
    }

    /**
     * Refused on ANY change, in either direction — the same rule as the
     * delivery price. A customer must be charged the number they were shown,
     * and being quietly given a bigger discount than the page displayed is
     * still a total nobody agreed to.
     */
    if (liveDiscount.amountMinor !== checkout.discount.amountMinor) {
      throw new StaleQuoteError(
        'discount',
        'The discount on this order has changed. Please review it before paying.',
      );
    }
  }

  /**
   * And the card is re-asked, for the reason the rate and the code are — with
   * one difference worth stating: a card's balance moves for reasons that have
   * nothing to do with this shopper. Somebody else holding the same code can
   * spend it, and the same person can spend it in another tab. So a card that
   * covered the whole order twenty minutes ago may cover half of it now.
   *
   * Refused rather than silently re-quoted: being asked for more money than the
   * page said, at the moment of paying, is exactly the surprise this check
   * exists to prevent.
   */
  if (checkout.giftCard) {
    const liveCard = context.giftCard;

    if (!liveCard || liveCard.cardId !== checkout.giftCard.cardId) {
      throw new StaleQuoteError(
        'gift_card',
        'That gift card can no longer be used on this order. Please review it before paying.',
      );
    }

    if (liveCard.amountMinor !== checkout.giftCard.amountMinor) {
      throw new StaleQuoteError(
        'gift_card',
        'The amount this gift card will cover has changed. Please review your order before paying.',
      );
    }
  }

  return totalsFor({
    lines: checkout.lines,
    shippingMinor: chosen.totalMinor,
    tax: checkout.tax,
    currency: checkout.currency,
    giftCardMinor: checkout.giftCard?.amountMinor ?? 0,
    /**
     * The whole point of the check above. Omitting this is what made the
     * shopper see one number and be charged another.
     */
    discountMinor: checkout.discount?.amountMinor ?? 0,
  });
}
