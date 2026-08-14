/**
 * Storefront · infrastructure/storefront-checkout.ts
 * Driving a checkout from a public page.
 *
 * The adapter between "somebody posted a form" and the checkout, orders and
 * payments modules. The storefront declares the port; this fulfils it using
 * whatever the platform has — so the day a checkout stops being a `Checkout`
 * aggregate, this file changes and the transport does not.
 *
 * Everything a customer sends arrives here as strings from a form, which is the
 * least trustworthy input the platform takes. Nothing is passed through: an
 * unrecognised field is ignored rather than stored, a chosen rate is matched
 * against the rates this store would actually quote, and a chosen payment
 * method against the providers it actually has. A customer who edits the HTML
 * gets a refusal, not a cheaper delivery.
 * Layer: infrastructure.
 */

import { place } from '../../modules/checkout/application';
import type { Checkout, ChosenRate, ShippingAddress } from '../../modules/checkout/domain';
import { readyToPlace } from '../../modules/checkout/domain';
import type { SqlCheckoutRepository } from '../../modules/checkout/infrastructure';
import { offlineRatesFor, type OfflineRate } from '../../modules/delivery/domain';
import { asProvider, instructionsFor, type OfflineMethod } from '../../modules/payments/domain';
import type { SqlOrderRepository } from '../../modules/orders/infrastructure';
import type {
  CheckoutRefusal,
  CheckoutView,
  PlacedView,
  StorefrontCheckout,
} from '../api/storefront-ports';

/** What the store offers, as this adapter needs it. */
export interface StoreOffering {
  /** The merchant's own delivery rates. Carrier apps join this list later. */
  rates(): Promise<readonly OfflineRate[]>;
  /** The merchant's own payment methods, likewise. */
  methods(): Promise<readonly OfflineMethod[]>;
  /** How this store determines tax — see the checkout module's `taxMode`. */
  taxMode(): Promise<'none' | 'provider'>;
  /** The draft request behind a cart token, if it has anything in it. */
  requestForCart(cartToken: string): Promise<{ id: string; currency: string } | null>;
  /** Titles for the confirmation and the order lines. */
  lineDetails(
    checkoutId: string,
  ): Promise<readonly { variantId: string; productId: string; title: string; sku: string | null }[]>;
}

/**
 * A merchant's payment instructions with the amount-bearing sentence removed.
 *
 * Used only before a total is knowable — no delivery rate chosen yet, or tax
 * still undetermined. Three things could go there and two of them are wrong:
 * the raw `{{ amount }}` is a placeholder shown to a shopper, and a partial sum
 * is a number they would be told to have ready and then charged differently.
 * The third is this: keep every sentence that still stands on its own and drop
 * the one that cannot be completed yet. "Pay by transfer. Send {{ amount }} to
 * 123." becomes "Pay by transfer."
 *
 * Null when nothing survives, so the caller renders no instruction at all
 * rather than an empty line under the method's name.
 */
function withoutAmountSentence(instructions: string): string | null {
  const kept = instructions
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !/\{\{\s*amount\s*\}\}/.test(sentence))
    .join(' ')
    .trim();
  return kept === '' ? null : kept;
}

export class SqlStorefrontCheckout implements StorefrontCheckout {
  constructor(
    private readonly checkouts: SqlCheckoutRepository,
    private readonly orders: SqlOrderRepository,
    private readonly offering: StoreOffering,
    /**
     * The same service the admin uses. Optional so a store without the
     * discounts module simply never offers a code field — and so this stayed a
     * drop-in change rather than a rewrite of every construction site.
     */
    private readonly discounts?: {
      evaluateCode(input: {
        code: string;
        subtotalMinor: number;
        currency: string;
      }): Promise<
        | { ok: true; amountMinor: number; discountId?: string }
        /**
         * A catalogue key and its values, not a sentence (**B66-001**). The
         * port names the shape rather than importing the module's union: the
         * storefront must not depend on `discounts`, and what it needs to know
         * is that the refusal is translatable, not which refusals exist.
         */
        | { ok: false; reason: string; params: Readonly<Record<string, string | number>> }
      >;
      /** Takes one use, or reports that there was none left to take. */
      countRedemption(id: string): Promise<boolean>;
      releaseRedemption(id: string): Promise<void>;
    },
    /**
     * Gift cards, optional for the same reason discounts are: a store without
     * the module simply never offers the field.
     *
     * `quote` looks a card up and says what it would pay without touching the
     * balance; `redeem` takes the money and reports whether it got it; `refund`
     * puts it back. Nothing here ever returns a code.
     */
    private readonly giftCards?: {
      quote(input: { code: string; amountDueMinor: number; currency: string }): Promise<
        | { ok: true; amountMinor: number; remainingMinor: number; cardId?: string; lastFour?: string }
        | { ok: false; why: string; reason: string }
      >;
      redeem(cardId: string, amountMinor: number): Promise<boolean>;
      refund(cardId: string, amountMinor: number): Promise<void>;
    },
  ) {}

  async open(cartToken: string): Promise<string | null> {
    const request = await this.offering.requestForCart(cartToken);
    if (!request) return null;
    return this.checkouts.openFromRequest(request.id, request.currency);
  }

  async view(token: string): Promise<CheckoutView | null> {
    const checkout = await this.checkouts.byToken(token);
    if (!checkout) return null;

    const details = await this.offering.lineDetails(checkout.id);
    const byVariant = new Map(details.map((detail) => [detail.variantId, detail]));

    const rates = await this.ratesFor(checkout);
    const methods = await this.offering.methods();

    const subtotal = checkout.lines.reduce(
      (total, line) => total + line.unitPriceMinor * line.quantity,
      0,
    );

    /**
     * What the customer will pay, once it is knowable at all.
     *
     * Null until a delivery rate is chosen and tax is determined, because a
     * "total" missing either is a number nobody should be shown or told to have
     * ready. One value, used for the Total row AND for the `{{ amount }}` in a
     * payment method's instructions — see below.
     */
    const discountMinor = checkout.discount?.amountMinor ?? 0;
    const chosenRate = rates.find((rate) => rate.code === checkout.chosenRate?.code);
    const orderTotal =
      chosenRate && checkout.tax.determined
        ? subtotal - discountMinor + chosenRate.totalMinor + checkout.tax.amountMinor
        : null;

    /**
     * What the shopper still pays, which is the order total LESS any gift card.
     *
     * The card is a payment rather than a price change, so the order's own
     * total is untouched — but this value feeds the payment instructions
     * ("have X ready for the courier"), and a courier is handed what is left,
     * not what the order was for.
     */
    const payableMinor =
      orderTotal === null
        ? null
        : Math.max(orderTotal - (checkout.giftCard?.amountMinor ?? 0), 0);

    return {
      token,
      discountCode: checkout.discount?.code ?? null,
      discountMinor: checkout.discount?.amountMinor ?? 0,
      giftCardLastFour: checkout.giftCard?.lastFour ?? null,
      giftCardMinor: checkout.giftCard?.amountMinor ?? 0,
      currency: checkout.currency,
      lines: checkout.lines.map((line) => ({
        title: byVariant.get(line.variantId)?.title ?? 'Item',
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
      })),
      subtotalMinor: subtotal,
      email: checkout.email,
      address: checkout.shippingAddress
        ? (checkout.shippingAddress as unknown as Record<string, string>)
        : null,
      rates: rates.map((rate) => ({
        code: rate.code,
        name: rate.name,
        description: rate.description,
        totalMinor: rate.totalMinor,
      })),
      chosenRateCode: checkout.chosenRate?.code ?? null,
      /**
       * Instructions are SUBSTITUTED here, not passed through raw.
       *
       * `instructionsFor` exists precisely so a merchant can write "have
       * {{ amount }} ready" once and never keep a number in step by hand — and
       * the confirmation page has always called it. The chooser did not, so a
       * shopper picking cash on delivery was shown the literal text
       * "Please have {{ amount }} ready for the courier." That is B33-002.
       *
       * The amount used is `payableMinor`, the same value the Total row above
       * renders, so the figure in the instructions cannot disagree with the
       * figure on the screen. Before the total is knowable there is no honest
       * number to insert, so the instruction is withheld rather than shown with
       * a placeholder or a partial sum.
       *
       * Zero is withheld for a different reason than null, and both are right.
       * Null means the amount is not knowable yet. Zero means a gift card has
       * covered the order outright and there is nothing to hand over — and
       * "Please have $0.00 ready for the courier" is not an instruction anyone
       * can follow. Only the sentence carrying the amount goes; a method whose
       * instructions say something else useful keeps saying it.
       */
      methods: methods
        .filter((method) => method.active)
        .map((method) => ({
          id: method.id,
          name: method.name,
          instructions:
            method.instructions === null || method.instructions === undefined
              ? null
              : payableMinor === null || payableMinor === 0
                ? withoutAmountSentence(method.instructions)
                : instructionsFor(method, {
                    formatted: formatMoney(payableMinor, checkout.currency),
                  }),
        })),
      chosenMethodId: checkout.paymentProviderId,
      taxMinor: checkout.tax.determined ? checkout.tax.amountMinor : null,
      payableMinor,
      missing: readyToPlace(checkout),
      placedReference: checkout.status === 'placed' ? await this.referenceFor(checkout.id) : null,
    };
  }

  /**
   * Records one step.
   *
   * Which step is inferred from which fields arrived, because each section of
   * the page is its own form — a customer saving their address must not have
   * their chosen delivery cleared because that form did not include it.
   */
  async update(
    token: string,
    fields: Readonly<Record<string, string>>,
  ): Promise<CheckoutRefusal | null> {
    /**
     * Returned rather than held on the instance.
     *
     * This service is built once per store and shared across requests, so a
     * refusal kept in a field would be one shopper's error message shown to the
     * next — the kind of cross-request leak that looks like a rendering bug for
     * weeks. It travels back with the call that caused it.
     */
    let refusal: CheckoutRefusal | null = null;
    const checkout = await this.checkouts.byToken(token);
    if (!checkout || checkout.status !== 'open') return null;

    const patch: Parameters<SqlCheckoutRepository['update']>[1] = {};

    if (typeof fields.email === 'string' && fields.email.trim() !== '') {
      patch.email = fields.email.trim();
    }

    if (typeof fields.line1 === 'string') {
      const address: ShippingAddress = {
        name: (fields.name ?? '').trim(),
        line1: (fields.line1 ?? '').trim(),
        line2: (fields.line2 ?? '').trim() || null,
        city: (fields.city ?? '').trim(),
        postalCode: (fields.postalCode ?? '').trim(),
        countryCode: (fields.countryCode ?? '').trim().toUpperCase(),
        phone: (fields.phone ?? '').trim() || null,
      };
      patch.shippingAddress = address;
    }

    /**
     * A chosen rate is looked up, never taken from the form.
     *
     * The price travels with the choice, and a price posted from a browser is
     * one the customer picked. Matching the code against what this store would
     * quote right now is the difference between choosing a delivery option and
     * naming its cost.
     */
    if (typeof fields.rate === 'string' && fields.rate !== '') {
      const available = await this.ratesFor(checkout);
      const chosen = available.find((rate) => rate.code === fields.rate);
      if (chosen) {
        const rate: ChosenRate = {
          code: chosen.code,
          name: chosen.name,
          totalMinor: chosen.totalMinor,
          phoneRequired: chosen.phoneRequired,
        };
        patch.chosenRate = rate;
      }
    }

    // Likewise: the id must name a method this store actually offers.
    if (typeof fields.payment_provider_id === 'string' && fields.payment_provider_id !== '') {
      const methods = await this.offering.methods();
      const chosen = methods.find(
        (method) => method.id === fields.payment_provider_id && method.active,
      );
      if (chosen) patch.paymentProviderId = chosen.id;
    }

    /**
     * Tax is settled as soon as the store says it owes none.
     *
     * A merchant who has chosen "not applicable" has answered the question, so
     * recording it here is what lets the checkout complete. A store on a
     * provider stays undetermined until one exists, and the page says so rather
     * than pretending.
     */
    if (!checkout.tax.determined && (await this.offering.taxMode()) === 'none') {
      patch.tax = { amountMinor: 0, source: 'not applicable' };
    }

    /**
     * A discount code, evaluated against THIS basket at the moment it is typed.
     *
     * The amount is stored, not the promise to recompute it: a percentage of
     * this basket is a fact about this basket, and re-deriving it later from a
     * code whose rules may have changed would quietly re-price an order
     * somebody already agreed to.
     *
     * An empty field removes whatever was applied — that is how a shopper takes
     * a code off, and it is the same submission rather than a second action.
     */
    if (typeof fields.discount_code === 'string' && this.discounts) {
      const typed = fields.discount_code.trim();
      if (typed === '') {
        patch.discount = null;
      } else {
        const subtotal = checkout.lines.reduce(
          (total, line) => total + line.unitPriceMinor * line.quantity,
          0,
        );
        const result = await this.discounts.evaluateCode({
          code: typed,
          subtotalMinor: subtotal,
          currency: checkout.currency,
        });
        /**
         * A code that does not apply leaves the basket alone AND says why
         * (**B66-001**).
         *
         * It used to do only the first half: the evaluation's refusal was
         * discarded here, so a shopper typed a code, pressed the button, and
         * watched it vanish with no explanation at all. The reason has been a
         * catalogue key since this batch, so it can travel to the page and be
         * read in the shopper's own language.
         */
        patch.discount = result.ok ? { code: typed.toUpperCase(), amountMinor: result.amountMinor } : null;
        if (!result.ok) {
          refusal = { code: result.reason, params: result.params, message: result.reason };
        }
      }
    }

    /**
     * A gift card, quoted against what this order would actually cost.
     *
     * Different from a discount in one way that shapes the whole flow: a
     * discount is a percentage of the goods and can be worked out the moment it
     * is typed, but a card pays what is DUE — so it cannot be quoted until
     * there is a total, which needs a delivery choice and a settled tax. A card
     * typed before then is refused with a reason rather than quoted against the
     * subtotal, because quoting against the subtotal would show a shopper a
     * card covering an order it does not cover.
     *
     * An empty field takes the card back off, the same way an empty code does.
     */
    if (typeof fields.gift_card_code === 'string' && this.giftCards) {
      const typed = fields.gift_card_code.trim();
      if (typed === '') {
        patch.giftCard = null;
      } else {
        /**
         * Quoted against the order AS THIS SUBMISSION LEAVES IT.
         *
         * The patch may itself be choosing the delivery rate in the same post,
         * so asking the stored checkout would quote against the total as it was
         * a moment ago. Merged first, then quoted.
         */
        const pending: Checkout = {
          ...checkout,
          chosenRate: patch.chosenRate ?? checkout.chosenRate,
          discount: patch.discount === undefined ? checkout.discount : patch.discount,
          tax: patch.tax ? { determined: true, ...patch.tax } : checkout.tax,
        };
        const due = await this.amountDueFor(pending);

        if (due === null) {
          refusal = {
            code: 'gift_card.needs_total',
            message:
              'Choose a delivery method first — a gift card pays what is due, and that is not settled yet.',
          };
        } else {
          const quote = await this.giftCards.quote({
            code: typed,
            amountDueMinor: due,
            currency: checkout.currency,
          });
          if (quote.ok && quote.cardId) {
            patch.giftCard = {
              cardId: quote.cardId,
              lastFour: quote.lastFour ?? '',
              amountMinor: quote.amountMinor,
            };
          } else {
            /**
             * A card that does not apply leaves the basket alone, and the
             * REASON travels back — "expired", "wrong currency" and "no balance
             * left" are different things to be told, and a single "that did not
             * work" would send a shopper to support for all three.
             */
            refusal = quote.ok
              ? { code: 'gift_card.refused', message: 'That gift card could not be applied.' }
              : /**
                 * The specific reason travels as the CODE, not only inside the
                 * sentence. A flat `gift_card.refused` for all five would have
                 * met the letter of R32 and none of its purpose — a translation
                 * cannot key off English, and "expired" and "wrong currency"
                 * need different words in every language the shop sells in.
                 */
                { code: `gift_card.${quote.why}`, message: quote.reason };
          }
        }
      }
    }

    if (Object.keys(patch).length > 0) await this.checkouts.update(token, patch);
    return refusal;
  }

  /**
   * What is still to pay on this checkout, or null while that is unknowable.
   *
   * The same arithmetic the view's `payableMinor` reports, in one place so a
   * card can never be quoted against a different number than the page shows —
   * which is B25-006's shape and the reason B33-002 exists.
   */
  private async amountDueFor(checkout: Checkout): Promise<number | null> {
    const rates = await this.ratesFor(checkout);
    const chosen = rates.find((rate) => rate.code === checkout.chosenRate?.code);
    if (!chosen || !checkout.tax.determined) return null;

    const subtotal = checkout.lines.reduce(
      (total, line) => total + line.unitPriceMinor * line.quantity,
      0,
    );
    const total =
      subtotal - (checkout.discount?.amountMinor ?? 0) + chosen.totalMinor + checkout.tax.amountMinor;

    // What a NEW card would pay is measured against the order less any card
    // already on it, so applying a second one cannot double-count.
    return Math.max(total - (checkout.giftCard?.amountMinor ?? 0), 0);
  }

  async place(token: string): Promise<PlacedView> {
    const checkout = await this.checkouts.byToken(token);
    if (!checkout) throw new Error('No such checkout.');

    const methods = await this.offering.methods();
    const chosen = methods.find((method) => method.id === checkout.paymentProviderId);
    const details = await this.offering.lineDetails(checkout.id);

    const placed = await place(checkout, {
      context: {
        availableRates: (await this.ratesFor(checkout)).map((rate) => ({
          code: rate.code,
          totalMinor: rate.totalMinor,
        })),
        provider: chosen ? asProvider(chosen) : null,
        // The same question the shopper's code was answered with, asked again
        // against the world as it is now rather than as it was.
        discount: await this.liveDiscountFor(checkout),
        // The card re-quoted against the order as it stands now, for the same
        // reason the rate and the code are re-asked.
        giftCard: await this.liveGiftCardFor(checkout),
      },
      redeemGiftCard: this.giftCards
        ? ({ cardId, amountMinor }) =>
            (this.giftCards as NonNullable<typeof this.giftCards>).redeem(cardId, amountMinor)
        : undefined,
      refundGiftCard: this.giftCards
        ? ({ cardId, amountMinor }) =>
            (this.giftCards as NonNullable<typeof this.giftCards>).refund(cardId, amountMinor)
        : undefined,
      claimDiscount: this.discounts
        ? ({ discountId }) => (this.discounts as NonNullable<typeof this.discounts>).countRedemption(discountId)
        : undefined,
      releaseDiscount: this.discounts
        ? ({ discountId }) => (this.discounts as NonNullable<typeof this.discounts>).releaseRedemption(discountId)
        : undefined,
      createOrder: ({ checkout: current, totals }) =>
        this.orders.createOrder({
          draft: {
            shippingAddress: current.shippingAddress,
            shippingCode: (current.chosenRate as ChosenRate).code,
            shippingName: (current.chosenRate as ChosenRate).name,
            lines: current.lines,
            taxSource: current.tax.determined ? current.tax.source : '',
          },
          /**
           * The totals already carry `discountMinor`; the CODE travels with
           * them here.
           *
           * It is on the checkout rather than in the totals because a total is
           * arithmetic and a code is a fact about which promotion this was —
           * and the order needs both, or it records a reduction nobody can
           * attribute.
           */
          totals: {
            ...totals,
            discountCode: current.discount?.code ?? null,
            /**
             * The card's last four travels the same way the code does, and for
             * the same reason: the totals are arithmetic, and which card this
             * was is a fact the order has to keep or the money is
             * unattributable.
             */
            giftCardLastFour: current.giftCard?.lastFour ?? null,
          },
          email: current.email ?? '',
          customerId: null,
          lineDetails: details,
        }),
      markPlaced: ({ checkoutId, orderId }) => this.checkouts.markPlaced(checkoutId, orderId),
      openSession: async ({ orderId, providerId, amountMinor, currency }) => {
        // Offline methods are accepted, not settled — nothing has been paid.
        const status = 'pending';
        const session = await this.orders.openSession({
          orderId, providerId, amountMinor, currency, status,
        });
        return { id: session.id, status };
      },
    });

    const total = await this.orders.totalFor(placed.orderId);
    const giftCardMinor = checkout.giftCard?.amountMinor ?? 0;

    return this.placedView({
      reference: placed.reference,
      email: checkout.email ?? '',
      totalMinor: total,
      giftCardMinor,
      currency: checkout.currency,
      chosen,
      paid: placed.paymentStatus === 'resolved',
    });
  }

  /**
   * One placed view, built once.
   *
   * `place` and `confirmation` are two answers to the same question — what did
   * this customer buy and what do they still owe — and they had drifted into
   * two copies of the arithmetic, both wrong in the same way. The instruction's
   * amount is derived HERE so there is one place it can be wrong, and the tests
   * only have to pin one.
   */
  private placedView(input: {
    reference: string;
    email: string;
    totalMinor: number;
    giftCardMinor: number;
    currency: string;
    chosen: OfflineMethod | undefined;
    paid: boolean;
  }): PlacedView {
    /**
     * Never below zero, for the reason `totalsFor` clamps: a card is capped at
     * the total when it is applied, and a negative amount owed would render as
     * "have −$5.00 ready", which is not a sentence.
     */
    const amountDueMinor = Math.max(input.totalMinor - input.giftCardMinor, 0);

    return {
      reference: input.reference,
      email: input.email,
      totalMinor: input.totalMinor,
      giftCardMinor: input.giftCardMinor,
      amountDueMinor,
      currency: input.currency,
      /**
       * The amount OWED, not the order's total.
       *
       * "Please have $49.99 ready for the courier" on an order where a gift
       * card already paid $20.00 asks a customer for money twice, and it is the
       * courier who has the argument about it.
       */
      instructions: !input.chosen
        ? null
        : // Nothing owed, so no sentence telling somebody what to have ready —
          // the same withholding the chooser does, for the same reason.
          amountDueMinor === 0
          ? withoutAmountSentence(input.chosen.instructions ?? '') || null
          : instructionsFor(input.chosen, {
              formatted: formatMoney(amountDueMinor, input.currency),
            }),
      paid: input.paid,
    };
  }

  async confirmation(token: string): Promise<PlacedView | null> {
    const checkout = await this.checkouts.byToken(token);
    if (!checkout || checkout.status !== 'placed') return null;

    const order = await this.orders.byCheckout(checkout.id);
    if (!order) return null;

    const methods = await this.offering.methods();
    const chosen = methods.find((method) => method.id === checkout.paymentProviderId);

    return this.placedView({
      reference: order.reference,
      email: order.email,
      totalMinor: order.totalMinor,
      /**
       * From the CHECKOUT, which keeps what the shopper agreed to even after
       * placing. The order now records this too, and a later reader should
       * prefer that — but the order repository's read model does not carry it
       * yet, and inventing a second source here is how the two start
       * disagreeing.
       */
      giftCardMinor: checkout.giftCard?.amountMinor ?? 0,
      currency: order.currency,
      chosen,
      paid: order.paymentStatus === 'paid',
    });
  }

  /**
   * The code on this checkout, re-evaluated against the world right now.
   *
   * Null when there is no code, when the store has no discounts module, or when
   * the code no longer applies — and the domain treats the last of those as a
   * stale quote rather than quietly dropping the discount, because the shopper
   * was shown a number that is no longer true.
   */
  private async liveDiscountFor(checkout: Checkout) {
    if (!checkout.discount || !this.discounts) return null;

    const subtotal = checkout.lines.reduce(
      (total, line) => total + line.unitPriceMinor * line.quantity,
      0,
    );
    const result = await this.discounts.evaluateCode({
      code: checkout.discount.code,
      subtotalMinor: subtotal,
      currency: checkout.currency,
    });

    // Without an id there is nothing to claim a redemption against, so this is
    // treated as "no longer applies" rather than as an unclaimed discount.
    if (!result.ok || !result.discountId) return null;
    return {
      id: result.discountId,
      code: checkout.discount.code,
      amountMinor: result.amountMinor,
    };
  }

  /**
   * The card re-quoted right now, or null if it would no longer pay this.
   *
   * Asked by CODE the shopper no longer has, so it is asked by id instead —
   * which is why the checkout stores the card id rather than the code. The
   * amount is re-derived against the live order, and `assertPlaceable` refuses
   * if it differs from what was shown.
   */
  private async liveGiftCardFor(checkout: Checkout) {
    if (!checkout.giftCard || !this.giftCards) return null;

    /**
     * The amount due WITHOUT this card, because that is what it is paying
     * towards. Subtracting it first would quote the card against an order it
     * has already reduced.
     */
    const due = await this.amountDueFor({ ...checkout, giftCard: null });
    if (due === null) return null;

    return { cardId: checkout.giftCard.cardId, amountMinor: Math.min(checkout.giftCard.amountMinor, due) };
  }

  /** The rates this store would quote for this checkout right now. */
  private async ratesFor(checkout: Checkout) {
    const configured = await this.offering.rates();
    return offlineRatesFor(configured, {
      currency: checkout.currency,
      destination: { countryCode: checkout.shippingAddress?.countryCode ?? '' },
      items: checkout.lines.map((line) => ({
        variantId: line.variantId,
        quantity: line.quantity,
        grams: 0,
        priceMinor: line.unitPriceMinor,
      })),
    });
  }

  private async referenceFor(checkoutId: string): Promise<string | null> {
    const order = await this.orders.byCheckout(checkoutId);
    return order?.reference ?? null;
  }
}

/** The same formatting the confirmation page uses, for the instructions. */
function formatMoney(minor: number, currency: string): string {
  const symbols: Record<string, string> = { USD: '$', GBP: '£', EUR: '€', INR: '₹', JPY: '¥' };
  const symbol = symbols[currency.toUpperCase()];
  const amount = (minor / 100).toFixed(2);
  return symbol ? `${symbol}${amount}` : `${amount} ${currency.toUpperCase()}`;
}
