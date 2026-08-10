/**
 * Checkout · domain/totals.ts
 * What the customer will be charged, and why it adds up.
 *
 * Every number here is an integer count of minor units. Not a convention, a
 * requirement: floating point on money is how a £10.00 order becomes £9.999999,
 * and the place it surfaces is a payment provider refusing an amount that does
 * not match what was authorised.
 *
 * **Tax is nullable, and that is the important decision in this file.** Most
 * jurisdictions require it on most sales, and this platform does not calculate
 * it — §25.1 says buy that, do not build it. So the honest states are "a
 * provider determined this much tax" and "nobody has determined it yet", NOT
 * "zero". A silent zero is a total that looks complete, gets charged, and
 * leaves the merchant owing money they never collected.
 *
 * A store that genuinely owes no tax says so explicitly. That is a decision
 * somebody made, which is different from a decision nobody made.
 * Layer: domain (pure).
 */

export interface CheckoutLine {
  readonly variantId: string;
  readonly quantity: number;
  /** What one costs, in minor units, as quoted when it was added. */
  readonly unitPriceMinor: number;
}

/**
 * The tax on a checkout.
 *
 * `determined: false` is not zero tax; it is an unanswered question. Nothing
 * may be charged while it is unanswered — see `assertPlaceable`.
 */
export type TaxState =
  | { readonly determined: false }
  | {
      readonly determined: true;
      readonly amountMinor: number;
      /**
       * Who worked it out. Recorded because a tax figure a merchant cannot
       * attribute is one they cannot defend, and "the platform said so" is not
       * an answer to an auditor.
       */
      readonly source: string;
    };

export const TAX_NOT_DETERMINED: TaxState = { determined: false };

export interface CheckoutTotals {
  readonly subtotalMinor: number;
  /** What a discount code took off the goods. Zero when none applies. */
  readonly discountMinor: number;
  readonly shippingMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  /**
   * What a gift card will pay towards this order. Zero when none is applied.
   *
   * Deliberately NOT part of `totalMinor`. A gift card is a payment, not a
   * price change: the order is still for the goods, the delivery and the tax it
   * was always for, and somebody has already paid the shop for the card. Taking
   * it off the total would understate what was sold, understate the tax base a
   * merchant has to account for, and make the order's own arithmetic disagree
   * with the money that moved.
   *
   * A discount is the other thing and is treated the other way: it reduces
   * `totalMinor`, because the merchant genuinely charged less.
   */
  readonly giftCardMinor: number;
  /**
   * What is still to be collected by a payment method: `totalMinor` less the
   * gift card. This is the number a provider is asked to take.
   */
  readonly amountDueMinor: number;
  readonly currency: string;
}

export class TotalsError extends Error {
  readonly status = 422;
  constructor(detail: string) {
    super(detail);
    this.name = 'TotalsError';
  }
}

/** A whole, non-negative count of minor units, or an error naming the field. */
function requireMinor(value: unknown, field: string): number {
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < 0) {
    throw new TotalsError(`${field} must be a whole number of minor units, not negative.`);
  }
  return amount;
}

/**
 * The sum of the lines, before shipping and tax.
 *
 * Quantities are checked as strictly as prices. A fractional quantity is not a
 * basket anybody assembled, and multiplying by it produces a subtotal with a
 * fraction of a penny in it that every later step then rounds differently.
 */
export function subtotalOf(lines: readonly CheckoutLine[]): number {
  let subtotal = 0;

  for (const line of lines) {
    const price = requireMinor(line.unitPriceMinor, 'A line price');
    const quantity = Number(line.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new TotalsError('A line quantity must be a whole number greater than zero.');
    }
    subtotal += price * quantity;
  }

  return subtotal;
}

/**
 * Everything the customer will be charged.
 *
 * Refuses rather than guesses when tax is unanswered. A caller that wants to
 * show a provisional basket before the address is known should render the
 * subtotal, not a total with a zero in place of an unknown.
 */
export function totalsFor(input: {
  readonly lines: readonly CheckoutLine[];
  readonly shippingMinor: number | null;
  readonly tax: TaxState;
  readonly currency: string;
  /** What a discount code took off, already evaluated against these lines. */
  readonly discountMinor?: number;
  /** What a gift card will pay, already quoted against the amount due. */
  readonly giftCardMinor?: number;
}): CheckoutTotals {
  const subtotal = subtotalOf(input.lines);

  /**
   * The discount is taken off the goods, before delivery and tax.
   *
   * Never below zero, and never applied to shipping: a code that made delivery
   * free would be a different product, and a negative goods total is a number
   * that reaches a payment provider. Clamped here rather than trusted from the
   * caller, because this is the last place that can.
   */
  const discount = Math.min(Math.max(input.discountMinor ?? 0, 0), subtotal);

  /**
   * Null shipping is "not chosen yet", and is refused for the same reason an
   * undetermined tax is: a total that silently omits delivery is one a customer
   * will believe.
   */
  if (input.shippingMinor === null) {
    throw new TotalsError('No delivery method has been chosen, so there is no total yet.');
  }
  const shipping = requireMinor(input.shippingMinor, 'The delivery cost');

  if (!input.tax.determined) {
    throw new TotalsError('Tax has not been determined, so there is no total yet.');
  }
  const tax = requireMinor(input.tax.amountMinor, 'The tax');

  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new TotalsError(`"${input.currency}" is not an ISO 4217 currency code.`);
  }

  // Summed from the parts every time rather than stored. A total held
  // separately is one that can disagree with its own lines, and the
  // disagreement is only ever found by a customer being charged the wrong
  // amount.
  const total = subtotal - discount + shipping + tax;

  /**
   * A card pays what it has, never more than is owed — and the clamp is here
   * rather than trusted from the caller for the same reason the discount's is:
   * this is the last place that can. A gift card larger than the order would
   * otherwise produce a negative amount due, which is a refund nobody
   * authorised travelling to a payment provider.
   */
  const giftCard = Math.min(Math.max(input.giftCardMinor ?? 0, 0), total);

  return {
    subtotalMinor: subtotal,
    discountMinor: discount,
    shippingMinor: shipping,
    taxMinor: tax,
    totalMinor: total,
    giftCardMinor: giftCard,
    amountDueMinor: total - giftCard,
    currency,
  };
}
