/**
 * Orders · infrastructure/request.repository.ts
 * Persistence for the Request aggregate. Lines are loaded and written with their
 * request, never independently — the aggregate boundary is enforced here as well
 * as in the domain, because a repository that exposes lines separately makes the
 * boundary advisory (§14.3).
 * Layer: infrastructure.
 */

import { type Connection, type ListQuery, money, type StoreId } from '@deservefirst/contracts';

import { StaleWriteError } from '../../../core/entity-toolkit';
import { ListEngine, type QueryExecutor } from '../../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../../core/list-engine/dialect';
import { Query, now } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import { requestResource } from '../contracts';
import { subtotal, type Request, type RequestLine } from '../domain';
import type { RequestRepository } from '../application';

const TABLE = 'requests';
const LINES = 'request_lines';

interface RequestRow extends Record<string, unknown> {
  id: string;
  reference: string;
  customer_id: string | null;
  contact_email: string | null;
  contact_name: string | null;
  status: string;
  currency: string;
  note: string | null;
  internal_note: string | null;
  quote_expires_at: Date | null;
  submitted_at: Date | null;
  responded_at: Date | null;
  version: number;
}

interface LineRow extends Record<string, unknown> {
  id: string;
  request_id: string;
  product_id: string;
  variant_id: string | null;
  title: string;
  sku: string | null;
  quantity: number;
  list_price_amount_minor: string | null;
  list_price_currency: string | null;
  quoted_price_amount_minor: string | null;
  quoted_price_currency: string | null;
  position: number;
  note: string | null;
}

export class SqlRequestRepository implements RequestRepository {
  private readonly listEngine: ListEngine;

  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Both tables declared. A line row without a tenant is money attached to no
     * store, and lines are only reached through their request — so nothing
     * downstream would have noticed.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [TABLE, LINES],
    }),
  ) {
    this.listEngine = new ListEngine(executor);
  }

  private storeId(): StoreId {
    return requireStoreContext('orders.requests').storeId;
  }

  private requests() {
    this.storeId();
    return this.query.table<RequestRow>(TABLE);
  }

  private lines() {
    this.storeId();
    return this.query.table<LineRow>(LINES);
  }

  async findById(id: string): Promise<Request | null> {
    const row = await this.requests().where('id', id).whereNull('deleted_at').first();
    if (!row) return null;

    // Lines always travel with their request. Loading them separately is how a
    // caller ends up holding a line with no currency and no status.
    const lineRows = await this.lines()
      .where('request_id', id)
      .orderBy('position', 'ASC')
      .get();

    return toDomain(row, lineRows);
  }

  async list(query: ListQuery): Promise<Connection<Request>> {
    const connection = await this.listEngine.list<RequestRow>({
      resource: requestResource,
      tableName: TABLE,
      query,
      dialect: this.dialect,
    });
    // The list does not load lines: a page of 50 requests would issue 50 extra
    // queries, and no list column needs them.
    return { ...connection, nodes: connection.nodes.map((row) => toDomain(row, [])) };
  }

  /**
   * Next sequence number for a human-facing reference. Derived from the highest
   * existing reference rather than a counter table, so the two cannot drift.
   */
  async nextSequence(): Promise<number> {
    const rows = await this.requests()
      .select('reference')
      .orderBy('created_at', 'DESC')
      .limit(50)
      .get();

    const highest = rows.reduce((max, row) => {
      const digits = /(\d+)\s*$/.exec(String(row.reference ?? ''));
      const value = digits ? Number(digits[1]) : 0;
      return value > max ? value : max;
    }, 1000);

    return highest + 1;
  }

  async insert(request: Request): Promise<Request> {
    await this.writeRequestRow(request, 'insert');
    await this.replaceLines(request);
    return request;
  }

  async update(request: Request, expectedVersion: number): Promise<Request> {
    const affected = await this.writeRequestRow(request, 'update', expectedVersion);
    if (affected === 0) {
      throw new StaleWriteError('Request', request.id, expectedVersion, request.version);
    }
    await this.replaceLines(request);
    return request;
  }

  private async writeRequestRow(
    request: Request,
    mode: 'insert' | 'update',
    expectedVersion?: number,
  ): Promise<number> {
    const total = subtotal(request);

    /**
     * One map, where there were a `values` array and a `columns` array paired
     * by position — and a third slice for the WHERE's three parameters. The way
     * that arrangement fails is a column added to one list and not the other,
     * which shifts every value after it and still counts correctly.
     */
    const values = {
      reference: request.reference,
      customer_id: request.customerId,
      contact_email: request.contactEmail,
      contact_name: request.contactName,
      status: request.status,
      currency: request.currency,
      line_count: request.lines.length,
      subtotal_amount_minor: total.amountMinor.toString(),
      subtotal_currency: total.currency,
      note: request.note,
      internal_note: request.internalNote,
      quote_expires_at: request.quoteExpiresAt,
      submitted_at: request.submittedAt,
      responded_at: request.respondedAt,
      version: request.version,
    };

    if (mode === 'insert') {
      await this.requests().insert([
        {
          id: request.id,
          // No public URL for a request, so the handle is the id — the unique
          // (store, handle) index still wants a value.
          handle: request.id,
          ...values,
        },
      ]);
      return 1;
    }

    return this.requests()
      .where('id', request.id)
      .where('version', expectedVersion as number)
      .whereNull('deleted_at')
      .update({ ...values, updated_at: now() });
  }

  /**
   * Lines are replaced wholesale rather than diffed. The set is small and bounded
   * (250), and a diff would have to reason about reordering, which is where
   * line-level merge bugs live.
   */
  private async replaceLines(request: Request): Promise<void> {
    await this.lines().where('request_id', request.id).delete();
    if (request.lines.length === 0) return;

    /**
     * One statement for the whole set. It was one INSERT per line, so a
     * 250-line quote — the bound the comment above refers to — was 250 round
     * trips after a DELETE had already emptied the table. Anything failing part
     * way through left a request whose lines were half its own.
     */
    await this.lines().insert(
      request.lines.map((line, position) => ({
        id: line.id,
        handle: line.id,
        request_id: request.id,
        product_id: line.productId,
        variant_id: line.variantId,
        title: line.title,
        sku: line.sku,
        quantity: line.quantity,
        list_price_amount_minor: line.listPrice.amountMinor.toString(),
        list_price_currency: line.listPrice.currency,
        quoted_price_amount_minor: line.quotedPrice?.amountMinor.toString() ?? null,
        quoted_price_currency: line.quotedPrice?.currency ?? null,
        position,
        note: line.note,
        version: 1,
      })),
    );
  }
}

function toDomain(row: RequestRow, lines: readonly LineRow[]): Request {
  return {
    id: row.id,
    reference: row.reference,
    customerId: row.customer_id,
    contactEmail: row.contact_email,
    contactName: row.contact_name,
    status: row.status as Request['status'],
    currency: row.currency,
    lines: lines.map(toLine),
    note: row.note,
    internalNote: row.internal_note,
    quoteExpiresAt: row.quote_expires_at,
    submittedAt: row.submitted_at,
    respondedAt: row.responded_at,
    version: Number(row.version),
  };
}

function toLine(row: LineRow): RequestLine {
  return {
    id: row.id,
    productId: row.product_id,
    variantId: row.variant_id,
    title: row.title,
    sku: row.sku,
    quantity: Number(row.quantity),
    listPrice: money(BigInt(row.list_price_amount_minor ?? '0'), row.list_price_currency ?? 'USD'),
    quotedPrice:
      row.quoted_price_amount_minor === null || row.quoted_price_amount_minor === undefined
        ? null
        : money(BigInt(row.quoted_price_amount_minor), row.quoted_price_currency ?? 'USD'),
    note: row.note,
  };
}
