/**
 * Orders · infrastructure/sql-order.repository.ts
 * Writing an order, which is a record of the past and never edited afterwards.
 *
 * Lives in the orders module because these are its tables. Checkout composes it
 * through a port — a module writing another's rows is a boundary the
 * module-boundaries rule catches for imports but cannot see for SQL, so it has
 * to be a structural decision rather than something a linter enforces.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Query, as, col, compare, now } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';
import { buildOrderReference, paymentStatusFor } from '../domain/order';

interface Row extends Record<string, unknown> {}

/** What checkout hands over. Structural, so orders does not depend on checkout. */
export interface OrderDraft {
  readonly shippingAddress: unknown;
  readonly shippingCode: string;
  readonly shippingName: string;
  readonly lines: readonly { variantId: string; quantity: number; unitPriceMinor: number }[];
  readonly taxSource: string;
}

export interface OrderTotals {
  readonly subtotalMinor: number;
  /**
   * What a discount took off. Zero when none applied.
   *
   * Recorded on the order rather than inferred, because an order is a record of
   * what happened: without it, subtotal + delivery + tax simply does not equal
   * the total, and the difference is money nobody can account for.
   */
  readonly discountMinor?: number;
  /** WHICH code did it, so "who used TENOFF" is a question with an answer. */
  readonly discountCode?: string | null;
  readonly shippingMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
  /**
   * What a gift card paid, and which card — the same pair as the discount, for
   * a related but distinct reason.
   *
   * A discount's amount is missing from `subtotal + delivery + tax = total`. A
   * gift card's is missing from something else: the gap between the total and
   * what a payment provider was actually asked for. Both are money the order
   * would otherwise fail to account for.
   */
  readonly giftCardMinor?: number;
  readonly giftCardLastFour?: string | null;
  readonly currency: string;
}

const TABLES = ['orders', 'order_lines', 'payment_sessions', 'checkouts'] as const;

export class SqlOrderRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * All four tables declared. `order_lines` and `payment_sessions` matter as
     * much as `orders`: a line is what the customer bought and a session is
     * what they paid, and either written without a tenant is money belonging to
     * no store — which nothing downstream would notice, because both are only
     * ever reached through their order.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [...TABLES],
    }),
  ) {}

  private storeId(): string {
    return requireStoreContext('orders').storeId;
  }

  private table<TRow extends Record<string, unknown> = Row>(name: string, alias?: string) {
    this.storeId();
    return this.query.table<TRow>(name, alias ? { alias } : {});
  }

  /**
   * Writes the order and its lines.
   *
   * The reference comes from a count rather than a sequence table, which is
   * honest about its limits: two orders placed in the same instant could
   * collide. Stage 1 is one store on one database (§ scale staging) and a
   * collision would be visible immediately as a duplicate key; a real sequence
   * belongs with the work that makes this concurrent, not before it.
   */
  async createOrder(input: {
    draft: OrderDraft;
    totals: OrderTotals;
    email: string;
    customerId: string | null;
    lineDetails: readonly { variantId: string; productId: string; title: string; sku: string | null }[];
  }): Promise<{ id: string; reference: string }> {
    const orderId = `ord_${randomUUID().replace(/-/g, '')}`;

    const placed = await this.table('orders').count();
    const reference = buildOrderReference('ORD-', placed + 1);
    const currency = input.totals.currency;

    await this.table('orders').insert([
      {
        id: orderId,
        handle: reference.toLowerCase(),
        created_at: now(),
        updated_at: now(),
        version: 1,
        reference,
        customer_id: input.customerId,
        email: input.email,
        currency,
        shipping_address: JSON.stringify(input.draft.shippingAddress),
        shipping_code: input.draft.shippingCode,
        shipping_name: input.draft.shippingName,
        subtotal_amount_minor: input.totals.subtotalMinor,
        subtotal_currency: currency,
        discount_total_amount_minor: input.totals.discountMinor ?? 0,
        discount_total_currency: currency,
        discount_code: input.totals.discountCode ?? null,
        shipping_total_amount_minor: input.totals.shippingMinor,
        shipping_total_currency: currency,
        tax_total_amount_minor: input.totals.taxMinor,
        tax_total_currency: currency,
        total_amount_minor: input.totals.totalMinor,
        total_currency: currency,
        // Written together with its currency, the same way every other money
        // pair here is — B25-007 was one half of a pair going in alone.
        gift_card_total_amount_minor: input.totals.giftCardMinor ?? 0,
        gift_card_total_currency: currency,
        gift_card_last_four: input.totals.giftCardLastFour ?? null,
        tax_source: input.draft.taxSource,
        payment_status: 'unpaid',
        fulfilment_status: 'unfulfilled',
        placed_at: now(),
        published_channels: '[]',
      },
    ]);

    const byVariant = new Map(input.lineDetails.map((detail) => [detail.variantId, detail]));

    /**
     * The lines in ONE statement. They were an insert each, immediately after
     * the order row was already written — so a failure part way through left an
     * order holding some of what the customer bought and charged for all of it.
     */
    if (input.draft.lines.length > 0) {
      await this.table('order_lines').insert(
        input.draft.lines.map((line) => {
          const detail = byVariant.get(line.variantId);
          return {
            id: `orl_${randomUUID().replace(/-/g, '')}`,
            handle: randomUUID().replace(/-/g, ''),
            created_at: now(),
            updated_at: now(),
            version: 1,
            order_id: orderId,
            product_id: detail?.productId ?? '',
            variant_id: line.variantId,
            title: detail?.title ?? '',
            sku: detail?.sku ?? '',
            quantity: line.quantity,
            unit_price_amount_minor: line.unitPriceMinor,
            unit_price_currency: currency,
            published_channels: '[]',
          };
        }),
      );
    }

    return { id: orderId, reference };
  }

  /**
   * Opens a payment session and records what it means for the order.
   *
   * The order's payment status is written from the session's, through
   * `paymentStatusFor`, rather than assumed — cash on delivery opens `pending`,
   * and an order that said `unpaid` for it would be one a merchant never ships.
   */
  async openSession(input: {
    orderId: string;
    providerId: string;
    amountMinor: number;
    currency: string;
    status: string;
  }): Promise<{ id: string }> {
    const sessionId = `ps_${randomUUID().replace(/-/g, '')}`;

    await this.table('payment_sessions').insert([
      {
        id: sessionId,
        handle: randomUUID().replace(/-/g, ''),
        created_at: now(),
        updated_at: now(),
        version: 1,
        provider_id: input.providerId,
        kind: 'payment',
        status: input.status,
        amount_amount_minor: input.amountMinor,
        amount_currency: input.currency,
        request_id: input.orderId,
        published_channels: '[]',
      },
    ]);

    await this.table('orders').where('id', input.orderId).update({
      payment_session_id: sessionId,
      // Written FROM the session's status rather than assumed: cash on delivery
      // opens `pending`, and an order that said `unpaid` is one nobody ships.
      payment_status: paymentStatusFor(input.status as never),
      updated_at: now(),
    });

    return { id: sessionId };
  }
  /** The total of one order, for the confirmation page. */
  async totalFor(orderId: string): Promise<number> {
    const row = await this.table('orders')
      .select(as(col('total_amount_minor'), 'total'))
      .where('id', orderId)
      .first();
    return Number(row?.total ?? 0);
  }

  /**
   * What one order was for.
   *
   * READ ONLY, and there is no counterpart that writes. Order lines are copied
   * at placement rather than referenced — renaming a product tomorrow must not
   * change what this order says the customer bought — so a surface that could
   * edit them would be a surface that rewrites history. That is also why this
   * is a hand-written endpoint rather than a declared resource: declaring one
   * would generate create, update and delete alongside the read.
   */
  async linesOf(orderId: string): Promise<
    readonly {
      id: string;
      title: string;
      sku: string | null;
      quantity: number;
      unitPriceMinor: number;
      currency: string;
    }[]
  > {
    const rows = await this.table('order_lines')
      .select(
        'id',
        'title',
        'sku',
        'quantity',
        as(col('unit_price_amount_minor'), 'unit_price'),
        as(col('unit_price_currency'), 'currency'),
      )
      .where('order_id', orderId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      title: String(row.title ?? ''),
      sku: row.sku === null || row.sku === undefined ? null : String(row.sku),
      quantity: Number(row.quantity ?? 0),
      unitPriceMinor: Number(row.unit_price ?? 0),
      currency: String(row.currency ?? 'USD'),
    }));
  }

  /**
   * The order a checkout became.
   *
   * Found through the checkout's own `order_id` rather than by searching orders
   * for a checkout column — the link belongs to the checkout, and duplicating
   * it would give two answers that can disagree.
   */
  async byCheckout(checkoutId: string): Promise<{
    reference: string;
    email: string;
    totalMinor: number;
    currency: string;
    paymentStatus: string;
  } | null> {
    const row = await this.table('checkouts', 'c')
      .select(
        as(col('o.reference'), 'reference'),
        as(col('o.email'), 'email'),
        as(col('o.total_amount_minor'), 'total'),
        as(col('o.total_currency'), 'currency'),
        as(col('o.payment_status'), 'payment_status'),
      )
      .join('orders', compare(col('o.id'), '=', col('c.order_id')), 'o')
      .where('c.id', checkoutId)
      .first();
    if (!row) return null;

    return {
      reference: String(row.reference),
      email: String(row.email ?? ''),
      totalMinor: Number(row.total ?? 0),
      currency: String(row.currency ?? 'USD'),
      paymentStatus: String(row.payment_status ?? 'unpaid'),
    };
  }

}
