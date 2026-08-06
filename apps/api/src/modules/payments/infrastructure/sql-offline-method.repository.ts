/**
 * Payments · infrastructure/sql-offline-method.repository.ts
 * Storing the payment methods a merchant collects themselves.
 *
 * A soft delete for the same reason as a delivery rate: a method removed while
 * somebody is mid-checkout must still resolve when their order is placed, so
 * the confirmation can still tell them how to pay.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { OfflineMethodService } from '../api/payments.controller';
import type { OfflineMethod } from '../domain';

interface Row extends Record<string, unknown> {}

export class SqlOfflineMethodRepository implements OfflineMethodService {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly storeId: string,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private toMethod(row: Row): OfflineMethod {
    return {
      id: String(row.id),
      name: String(row.name ?? ''),
      instructions: String(row.instructions ?? ''),
      requiresApproval: row.requires_approval === 1 || row.requires_approval === true,
      active: row.active === 1 || row.active === true,
    };
  }

  async list(): Promise<readonly OfflineMethod[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('offline_payment_methods')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('name')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toMethod(row));
  }

  async get(id: string): Promise<OfflineMethod | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('offline_payment_methods')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
          AND ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('deleted_at')} IS NULL LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toMethod(rows[0]) : null;
  }

  async create(method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod> {
    const writer = writerFor(this.executor, 'creating a payment method');
    const id = `opm_${randomUUID().replace(/-/g, '')}`;
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('offline_payment_methods')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('name')}, ${this.q('instructions')}, ${this.q('requires_approval')},
         ${this.q('active')}, ${this.q('published_channels')})
      VALUES (${bind.add(id)}, ${bind.add(this.storeId)}, ${bind.add(id.slice(-12))},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(method.name)}, ${bind.add(method.instructions)},
              ${bind.add(method.requiresApproval ? 1 : 0)}, ${bind.add(method.active ? 1 : 0)},
              '[]')`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return { id, ...method };
  }

  async update(id: string, method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod> {
    const writer = writerFor(this.executor, 'updating a payment method');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('offline_payment_methods')}
        SET ${this.q('name')} = ${bind.add(method.name)},
            ${this.q('instructions')} = ${bind.add(method.instructions)},
            ${this.q('requires_approval')} = ${bind.add(method.requiresApproval ? 1 : 0)},
            ${this.q('active')} = ${bind.add(method.active ? 1 : 0)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
      WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
        AND ${this.q('id')} = ${bind.add(id)}`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return { id, ...method };
  }

  async remove(id: string): Promise<void> {
    const writer = writerFor(this.executor, 'removing a payment method');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('offline_payment_methods')}
        SET ${this.q('deleted_at')} = CURRENT_TIMESTAMP(3)
      WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
        AND ${this.q('id')} = ${bind.add(id)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }
}
