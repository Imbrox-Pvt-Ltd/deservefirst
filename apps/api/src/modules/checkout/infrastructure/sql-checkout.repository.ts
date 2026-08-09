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
 * Every statement is built with `Binder`, and every value is added at the point
 * its placeholder appears in the SQL text. That is not style: a binder consumes
 * values in the order they are added and MySQL's `?` takes the next one, so a
 * value added out of text order lands in the wrong slot silently. It has bitten
 * this codebase four times, and here the wrong slot would be a price.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';
import type { Checkout, ChosenRate, ShippingAddress } from '../domain/checkout';

interface Row extends Record<string, unknown> {}

export class SqlCheckoutRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private storeId(): string {
    return requireStoreContext('checkout').storeId;
  }

  /**
   * Opens a checkout from a draft request.
   *
   * The lines are COPIED rather than referenced. A checkout is a quote, and a
   * quote whose prices follow the catalogue is not one — a customer part-way
   * through paying must not have the number change under them because a
   * merchant edited a price in another tab.
   */
  async openFromRequest(requestId: string, currency: string): Promise<string> {
    const writer = writerFor(this.executor, 'opening a checkout');
    const token = randomUUID().replace(/-/g, '');
    const checkoutId = `chk_${randomUUID().replace(/-/g, '')}`;

    const create = new Binder(this.dialect);
    const createSql = `INSERT INTO ${this.q('checkouts')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('token')}, ${this.q('status')}, ${this.q('currency')},
         ${this.q('request_id')}, ${this.q('published_channels')})
      VALUES (${create.add(checkoutId)}, ${create.add(this.storeId())}, ${create.add(token)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${create.add(token)}, 'open', ${create.add(currency)},
              ${create.add(requestId)}, '[]')`;

    const created = create.finish(createSql);
    await writer.execute(created.sql, created.parameters);

    const lines = new Binder(this.dialect);
    const linesSql = `SELECT l.*, p.${this.q('handle')} AS product_handle
         FROM ${this.q('request_lines')} l
         LEFT JOIN ${this.q('products')} p ON p.${this.q('id')} = l.${this.q('product_id')}
        WHERE l.${this.q('store_id')} = ${lines.add(this.storeId())}
          AND l.${this.q('request_id')} = ${lines.add(requestId)}
          AND l.${this.q('deleted_at')} IS NULL
        ORDER BY l.${this.q('position')} ASC`;

    const found = lines.finish(linesSql);
    const rows = await this.executor.query<Row>(found.sql, found.parameters);

    for (const row of rows) {
      const line = new Binder(this.dialect);
      const sql = `INSERT INTO ${this.q('checkout_lines')}
          (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
           ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
           ${this.q('checkout_id')}, ${this.q('product_id')}, ${this.q('variant_id')},
           ${this.q('title')}, ${this.q('sku')}, ${this.q('quantity')},
           ${this.q('unit_price_amount_minor')}, ${this.q('unit_price_currency')},
           ${this.q('published_channels')})
        VALUES (${line.add(`chl_${randomUUID().replace(/-/g, '')}`)}, ${line.add(this.storeId())},
                ${line.add(randomUUID().replace(/-/g, ''))},
                CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
                ${line.add(checkoutId)}, ${line.add(String(row.product_id ?? ''))},
                ${line.add(String(row.variant_id ?? ''))}, ${line.add(String(row.title ?? ''))},
                ${line.add((row.sku as string | null) ?? '')}, ${line.add(Number(row.quantity ?? 0))},
                ${line.add(Number(row.list_price_amount_minor ?? 0))}, ${line.add(currency)},
                '[]')`;

      const statement = line.finish(sql);
      await writer.execute(statement.sql, statement.parameters);
    }

    return token;
  }

  /** The checkout behind a token, with its lines, or null. */
  async byToken(token: string): Promise<Checkout | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('checkouts')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('token')} = ${bind.add(token)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;

    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    const row = rows[0];
    if (!row) return null;

    const lines = new Binder(this.dialect);
    const linesSql = `SELECT * FROM ${this.q('checkout_lines')}
        WHERE ${this.q('store_id')} = ${lines.add(this.storeId())}
          AND ${this.q('checkout_id')} = ${lines.add(String(row.id))}
          AND ${this.q('deleted_at')} IS NULL`;

    const found = lines.finish(linesSql);
    const lineRows = await this.executor.query<Row>(found.sql, found.parameters);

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
    },
  ): Promise<void> {
    const writer = writerFor(this.executor, 'updating a checkout');
    const bind = new Binder(this.dialect);
    const sets: string[] = [`${this.q('updated_at')} = CURRENT_TIMESTAMP(3)`];

    if (patch.email !== undefined) sets.push(`${this.q('email')} = ${bind.add(patch.email)}`);
    if (patch.shippingAddress !== undefined) {
      sets.push(`${this.q('shipping_address')} = ${bind.add(JSON.stringify(patch.shippingAddress))}`);
    }
    if (patch.chosenRate !== undefined) {
      sets.push(`${this.q('chosen_rate')} = ${bind.add(JSON.stringify(patch.chosenRate))}`);
    }
    if (patch.paymentProviderId !== undefined) {
      sets.push(`${this.q('payment_provider_id')} = ${bind.add(patch.paymentProviderId)}`);
    }
    if (patch.tax !== undefined) {
      sets.push(`${this.q('tax_total_amount_minor')} = ${bind.add(patch.tax.amountMinor)}`);
      sets.push(`${this.q('tax_source')} = ${bind.add(patch.tax.source)}`);
    }
    if (patch.discount !== undefined) {
      // Both columns move together, so a code can never outlive its amount.
      sets.push(`${this.q('discount_code')} = ${bind.add(patch.discount?.code ?? null)}`);
      sets.push(
        `${this.q('discount_total_amount_minor')} = ${bind.add(patch.discount?.amountMinor ?? null)}`,
      );
      /**
       * The checkout's own currency, read from the row being updated.
       *
       * This used to write the literal string `'store'` — meant as "whatever
       * the store trades in", and never once executed, because the column is
       * `char(3)` and MySQL refused all five characters. Applying a code on a
       * real storefront returned a 500 every time.
       *
       * Taken from the column rather than passed in, so the amount and its
       * currency cannot drift apart: they are, by definition, the same money
       * as the rest of this checkout.
       */
      sets.push(
        patch.discount
          ? `${this.q('discount_total_currency')} = ${this.q('currency')}`
          : `${this.q('discount_total_currency')} = ${bind.add(null)}`,
      );
    }

    const sql = `UPDATE ${this.q('checkouts')} SET ${sets.join(', ')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('token')} = ${bind.add(token)}
          AND ${this.q('status')} = 'open'`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /** Closes the checkout so it cannot be placed twice. */
  async markPlaced(checkoutId: string, orderId: string): Promise<void> {
    const writer = writerFor(this.executor, 'closing a checkout');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('checkouts')}
        SET ${this.q('status')} = 'placed', ${this.q('order_id')} = ${bind.add(orderId)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3)
      WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
        AND ${this.q('id')} = ${bind.add(checkoutId)}
        AND ${this.q('status')} = 'open'`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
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
