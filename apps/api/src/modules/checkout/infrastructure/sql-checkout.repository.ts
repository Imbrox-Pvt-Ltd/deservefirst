/**
 * Checkout · infrastructure/sql-checkout.repository.ts
 * Checkouts, orders and payment sessions, in the database.
 *
 * ONLY checkouts. Writing the order or the payment session from here would
 * mean this module reaching into another's tables — which the module-boundaries
 * rule catches for imports but cannot see for SQL. `place` composes the three
 * through ports instead, and the composition root supplies each from the module
 * that owns it.
 *
 * Every statement goes through the Query Adapter (ADR 0007). This file used to
 * build them with `Binder` by hand, with a comment explaining that a value
 * added out of text order lands in the wrong slot silently — a bug that had
 * bitten this codebase four times, and where the wrong slot would have been a
 * price. The adapter removes the choice: a caller never writes a placeholder.
 *
 * It also removes the `'store'` literal that once went into a `char(3)`
 * currency column and made every discount application a 500 (B25-007). Column
 * references are expressions here, not strings.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { as, col, compare, now, type Query, type Valued } from '../../../core/query';
import type { Checkout, ChosenRate, ShippingAddress } from '../domain/checkout';

interface Row extends Record<string, unknown> {}

export class SqlCheckoutRepository {
  constructor(private readonly query: Query) {}

  /**
   * Opens a checkout from a draft request.
   *
   * The lines are COPIED rather than referenced. A checkout is a quote, and a
   * quote whose prices follow the catalogue is not one — a customer part-way
   * through paying must not have the number change under them because a
   * merchant edited a price in another tab.
   */
  async openFromRequest(requestId: string, currency: string): Promise<string> {
    const token = randomUUID().replace(/-/g, '');
    const checkoutId = `chk_${randomUUID().replace(/-/g, '')}`;

    /**
     * The checkout and its lines are ONE unit of work.
     *
     * This used to be a write followed by a loop of writes. A failure part-way
     * through left a checkout holding some of its lines — a quote missing items,
     * which a shopper would have paid for. There was no way to express the
     * alternative before Batch 28 wired transactions; there is now, and this is
     * the first path that needed it.
     *
     * The store predicate on every statement is injected, so none of them names
     * a tenant any more.
     */
    await this.query.transaction(async (tx) => {
      await tx.table('checkouts').insert([
        {
          id: checkoutId,
          handle: token,
          created_at: now(),
          updated_at: now(),
          version: 1,
          token,
          status: 'open',
          currency,
          request_id: requestId,
          published_channels: '[]',
        },
      ]);

      const rows = await tx
        .table<Row>('request_lines', { alias: 'l' })
        .select(as(col('l.product_id'), 'product_id'), as(col('l.variant_id'), 'variant_id'),
          as(col('l.title'), 'title'), as(col('l.sku'), 'sku'), as(col('l.quantity'), 'quantity'),
          as(col('l.list_price_amount_minor'), 'list_price_amount_minor'))
        .where('l.request_id', requestId)
        .whereNull('l.deleted_at')
        .orderBy('l.position', 'ASC')
        .get();

      if (rows.length === 0) return;

      /**
       * One INSERT for every line rather than one per line.
       *
       * The adapter checks that every row names the same columns, so the
       * multi-row form cannot shift a value into a neighbouring column — which
       * is the failure that made the loop feel safer than it was.
       */
      await tx.table('checkout_lines').insert(
        rows.map((row) => ({
          id: `chl_${randomUUID().replace(/-/g, '')}`,
          handle: randomUUID().replace(/-/g, ''),
          created_at: now(),
          updated_at: now(),
          version: 1,
          checkout_id: checkoutId,
          product_id: String(row.product_id ?? ''),
          variant_id: String(row.variant_id ?? ''),
          title: String(row.title ?? ''),
          sku: (row.sku as string | null) ?? '',
          quantity: Number(row.quantity ?? 0),
          unit_price_amount_minor: Number(row.list_price_amount_minor ?? 0),
          unit_price_currency: currency,
          published_channels: '[]',
        })),
      );
    });

    return token;
  }

  /** The checkout behind a token, with its lines, or null. */
  async byToken(token: string): Promise<Checkout | null> {
    const row = await this.query
      .table<Row>('checkouts')
      .where('token', token)
      .whereNull('deleted_at')
      .first();
    if (!row) return null;

    const lineRows = await this.query
      .table<Row>('checkout_lines')
      .where('checkout_id', String(row.id))
      .whereNull('deleted_at')
      .get();

    const taxAmount = row.tax_total_amount_minor;
    const taxSource = String(row.tax_source ?? '').trim();

    return {
      id: String(row.id),
      status: String(row.status ?? 'open') as Checkout['status'],
      currency: String(row.currency ?? 'USD'),
      lines: lineRows.map((line) => ({
        variantId: String(line.variant_id ?? ''),
        quantity: Number(line.quantity ?? 0),
        unitPriceMinor: Number(line.unit_price_amount_minor ?? 0),
      })),
      email: (row.email as string | null) ?? null,
      shippingAddress: parseJson<ShippingAddress>(row.shipping_address),
      chosenRate: parseJson<ChosenRate>(row.chosen_rate),
      paymentProviderId: (row.payment_provider_id as string | null) ?? null,
      /**
       * Both halves or nothing. A stored amount with no code is a reduction
       * nobody can attribute, and a code with no amount is one nothing applied.
       */
      discount:
        row.discount_code && row.discount_total_amount_minor !== null
          ? {
              code: String(row.discount_code),
              amountMinor: Number(row.discount_total_amount_minor ?? 0),
            }
          : null,
      /**
       * All three or nothing, for the same reason the discount needs both: a
       * card id with no amount is a reference to money nobody counted, and an
       * amount with no card is a payment nothing can be taken from.
       */
      giftCard:
        row.gift_card_id && row.gift_card_total_amount_minor !== null
          ? {
              cardId: String(row.gift_card_id),
              lastFour: String(row.gift_card_last_four ?? ''),
              amountMinor: Number(row.gift_card_total_amount_minor ?? 0),
            }
          : null,
      /**
       * Undetermined unless BOTH the amount and the source are present.
       *
       * A stored amount with no source is a figure nobody can attribute, which
       * `assertOrderValid` refuses anyway — treating it as determined here
       * would push the failure to the last possible moment instead of the first.
       */
      tax:
        taxAmount === null || taxAmount === undefined || taxSource === ''
          ? { determined: false }
          : { determined: true, amountMinor: Number(taxAmount), source: taxSource },
    };
  }

  /** Records one of the four decisions. Only the fields given are touched. */
  async update(
    token: string,
    patch: {
      email?: string;
      shippingAddress?: ShippingAddress;
      chosenRate?: ChosenRate;
      paymentProviderId?: string;
      tax?: { amountMinor: number; source: string };
      /** `null` removes a code the shopper applied and then thought better of. */
      discount?: { code: string; amountMinor: number } | null;
      /** `null` takes a gift card back off, which a shopper may do at any time. */
      giftCard?: { cardId: string; lastFour: string; amountMinor: number } | null;
    },
  ): Promise<void> {
    const assignments: Record<string, Valued> = { updated_at: now() };

    if (patch.email !== undefined) assignments.email = patch.email;
    if (patch.shippingAddress !== undefined) {
      assignments.shipping_address = JSON.stringify(patch.shippingAddress);
    }
    if (patch.chosenRate !== undefined) {
      assignments.chosen_rate = JSON.stringify(patch.chosenRate);
    }
    if (patch.paymentProviderId !== undefined) {
      assignments.payment_provider_id = patch.paymentProviderId;
    }
    if (patch.tax !== undefined) {
      assignments.tax_total_amount_minor = patch.tax.amountMinor;
      assignments.tax_source = patch.tax.source;
    }
    if (patch.discount !== undefined) {
      // All three columns move together, so a code can never outlive its amount.
      assignments.discount_code = patch.discount?.code ?? null;
      assignments.discount_total_amount_minor = patch.discount?.amountMinor ?? null;
      /**
       * The checkout's own currency, as a COLUMN REFERENCE.
       *
       * This once wrote the literal string `'store'` — meant as "whatever the
       * store trades in" — into a `char(3)` column, so applying a code on a
       * real storefront returned a 500 every time (B25-007). Written as an
       * expression it cannot be mistaken for a value again, and the amount and
       * its currency cannot drift apart.
       */
      assignments.discount_total_currency = patch.discount ? col('currency') : null;
    }
    if (patch.giftCard !== undefined) {
      // All four columns move together, so a card can never outlive its amount.
      assignments.gift_card_id = patch.giftCard?.cardId ?? null;
      assignments.gift_card_last_four = patch.giftCard?.lastFour ?? null;
      assignments.gift_card_total_amount_minor = patch.giftCard?.amountMinor ?? null;
      // The checkout's own currency, as a column reference — B25-007's lesson.
      assignments.gift_card_total_currency = patch.giftCard ? col('currency') : null;
    }

    await this.query
      .table('checkouts')
      .where('token', token)
      .where('status', 'open')
      .update(assignments);
  }

  /** Closes the checkout so it cannot be placed twice. */
  async markPlaced(checkoutId: string, orderId: string): Promise<void> {
    await this.query
      .table('checkouts')
      .where('id', checkoutId)
      .where('status', 'open')
      .update({ status: 'placed', order_id: orderId, updated_at: now() });
  }
}

function parseJson<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
