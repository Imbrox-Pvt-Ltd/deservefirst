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

import { Query, add, col, now } from '../../../core/query';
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
    /**
     * The store is a CONSTRUCTOR argument here, not an ambient one — this
     * service is built per store by the composition root — so the adapter is
     * told which tenant with `forStore` rather than reading a request context
     * that may not exist. Same predicate, same INSERT VALUES, on the caller's
     * word.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['offline_payment_methods'],
    }),
  ) {}

  private methods() {
    return this.query.forStore(this.storeId).table<Row>('offline_payment_methods');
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
    const rows = await this.methods().whereNull('deleted_at').orderBy('name', 'ASC').get();
    return rows.map((row) => this.toMethod(row));
  }

  async get(id: string): Promise<OfflineMethod | null> {
    const row = await this.methods().where('id', id).whereNull('deleted_at').first();
    return row ? this.toMethod(row) : null;
  }

  async create(method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod> {
    const id = `opm_${randomUUID().replace(/-/g, '')}`;
    await this.methods().insert([
      {
        id,
        handle: id.slice(-12),
        created_at: now(),
        updated_at: now(),
        version: 1,
        published_channels: '[]',
        ...this.columnsOf(method),
      },
    ]);
    return { id, ...method };
  }

  async update(id: string, method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod> {
    await this.methods()
      .where('id', id)
      .update({
        ...this.columnsOf(method),
        updated_at: now(),
        version: add(col('version'), 1),
      });
    return { id, ...method };
  }

  /** The columns a create and an update both write — one list, not two. */
  private columnsOf(method: Omit<OfflineMethod, 'id'>): Record<string, string | number> {
    return {
      name: method.name,
      instructions: method.instructions,
      requires_approval: method.requiresApproval ? 1 : 0,
      active: method.active ? 1 : 0,
    };
  }

  async remove(id: string): Promise<void> {
    await this.methods().where('id', id).update({ deleted_at: now() });
  }
}
