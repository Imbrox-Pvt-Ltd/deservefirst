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

import { Binder, writerFor } from '../../../core/database/bind';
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
  readonly currency: string;
}

export class SqlOrderRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private storeId(): string {
    return requireStoreContext('orders').storeId;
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
    const writer = writerFor(this.executor, 'creating an order');
    const orderId = `ord_${randomUUID().replace(/-/g, '')}`;

    const counting = new Binder(this.dialect);
    const countSql = `SELECT COUNT(*) AS n FROM ${this.q('orders')}
        WHERE ${this.q('store_id')} = ${counting.add(this.storeId())}`;
    const counted = counting.finish(countSql);
    const countRows = await this.executor.query<Row>(counted.sql, counted.parameters);
    const reference = buildOrderReference('ORD-', Number(countRows[0]?.n ?? 0) + 1);

        const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('orders')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('reference')}, ${this.q('customer_id')}, ${this.q('email')},
         ${this.q('currency')}, ${this.q('shipping_address')},
         ${this.q('shipping_code')}, ${this.q('shipping_name')},
         ${this.q('subtotal_amount_minor')}, ${this.q('subtotal_currency')},
         ${this.q('discount_total_amount_minor')}, ${this.q('discount_total_currency')},
         ${this.q('discount_code')},
         ${this.q('shipping_total_amount_minor')}, ${this.q('shipping_total_currency')},
         ${this.q('tax_total_amount_minor')}, ${this.q('tax_total_currency')},
         ${this.q('total_amount_minor')}, ${this.q('total_currency')},
         ${this.q('tax_source')}, ${this.q('payment_status')}, ${this.q('fulfilment_status')},
         ${this.q('placed_at')}, ${this.q('published_channels')})
      VALUES (${bind.add(orderId)}, ${bind.add(this.storeId())}, ${bind.add(reference.toLowerCase())},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(reference)}, ${bind.add(input.customerId)}, ${bind.add(input.email)},
              ${bind.add(input.totals.currency)},
              ${bind.add(JSON.stringify(input.draft.shippingAddress))},
              ${bind.add(input.draft.shippingCode)}, ${bind.add(input.draft.shippingName)},
              ${bind.add(input.totals.subtotalMinor)}, ${bind.add(input.totals.currency)},
              ${bind.add(input.totals.discountMinor ?? 0)}, ${bind.add(input.totals.currency)},
              ${bind.add(input.totals.discountCode ?? null)},
              ${bind.add(input.totals.shippingMinor)}, ${bind.add(input.totals.currency)},
              ${bind.add(input.totals.taxMinor)}, ${bind.add(input.totals.currency)},
              ${bind.add(input.totals.totalMinor)}, ${bind.add(input.totals.currency)},
              ${bind.add(input.draft.taxSource)}, 'unpaid', 'unfulfilled',
              CURRENT_TIMESTAMP(3), '[]')`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);

    const byVariant = new Map(input.lineDetails.map((detail) => [detail.variantId, detail]));

    for (const line of input.draft.lines) {
      const detail = byVariant.get(line.variantId);
      const item = new Binder(this.dialect);
      const itemSql = `INSERT INTO ${this.q('order_lines')}
          (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
           ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
           ${this.q('order_id')}, ${this.q('product_id')}, ${this.q('variant_id')},
           ${this.q('title')}, ${this.q('sku')}, ${this.q('quantity')},
           ${this.q('unit_price_amount_minor')}, ${this.q('unit_price_currency')},
           ${this.q('published_channels')})
        VALUES (${item.add(`orl_${randomUUID().replace(/-/g, '')}`)}, ${item.add(this.storeId())},
                ${item.add(randomUUID().replace(/-/g, ''))},
                CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
                ${item.add(orderId)}, ${item.add(detail?.productId ?? '')},
                ${item.add(line.variantId)}, ${item.add(detail?.title ?? '')},
                ${item.add(detail?.sku ?? '')}, ${item.add(line.quantity)},
                ${item.add(line.unitPriceMinor)}, ${item.add(input.totals.currency)},
                '[]')`;

      const written = item.finish(itemSql);
      await writer.execute(written.sql, written.parameters);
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
    const writer = writerFor(this.executor, 'opening a payment session');
    const sessionId = `ps_${randomUUID().replace(/-/g, '')}`;

    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('payment_sessions')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('provider_id')}, ${this.q('kind')}, ${this.q('status')},
         ${this.q('amount_amount_minor')}, ${this.q('amount_currency')},
         ${this.q('request_id')}, ${this.q('published_channels')})
      VALUES (${bind.add(sessionId)}, ${bind.add(this.storeId())},
              ${bind.add(randomUUID().replace(/-/g, ''))},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(input.providerId)}, 'payment', ${bind.add(input.status)},
              ${bind.add(input.amountMinor)}, ${bind.add(input.currency)},
              ${bind.add(input.orderId)}, '[]')`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);

    const order = new Binder(this.dialect);
    const orderSql = `UPDATE ${this.q('orders')}
        SET ${this.q('payment_session_id')} = ${order.add(sessionId)},
            ${this.q('payment_status')} = ${order.add(paymentStatusFor(input.status as never))},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3)
      WHERE ${this.q('store_id')} = ${order.add(this.storeId())}
        AND ${this.q('id')} = ${order.add(input.orderId)}`;

    const updated = order.finish(orderSql);
    await writer.execute(updated.sql, updated.parameters);

    return { id: sessionId };
  }
  /** The total of one order, for the confirmation page. */
  async totalFor(orderId: string): Promise<number> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('total_amount_minor')} AS total FROM ${this.q('orders')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('id')} = ${bind.add(orderId)} LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return Number(rows[0]?.total ?? 0);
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
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('title')}, ${this.q('sku')},
                        ${this.q('quantity')}, ${this.q('unit_price_amount_minor')} AS unit_price,
                        ${this.q('unit_price_currency')} AS currency
                   FROM ${this.q('order_lines')}
                  WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
                    AND ${this.q('order_id')} = ${bind.add(orderId)}
                    AND ${this.q('deleted_at')} IS NULL
                  ORDER BY ${this.q('created_at')} ASC`;

    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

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
    const bind = new Binder(this.dialect);
    const sql = `SELECT o.${this.q('reference')} AS reference, o.${this.q('email')} AS email,
                        o.${this.q('total_amount_minor')} AS total, o.${this.q('total_currency')} AS currency,
                        o.${this.q('payment_status')} AS payment_status
           FROM ${this.q('checkouts')} c
           JOIN ${this.q('orders')} o ON o.${this.q('id')} = c.${this.q('order_id')}
          WHERE c.${this.q('store_id')} = ${bind.add(this.storeId())}
            AND c.${this.q('id')} = ${bind.add(checkoutId)}
          LIMIT 1`;

    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    const row = rows[0];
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
