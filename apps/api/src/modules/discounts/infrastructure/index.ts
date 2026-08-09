/**
 * Discounts · infrastructure/index.ts
 * A store's discount codes.
 *
 * Store-scoped on every statement through the shared aggregate repository, so
 * one shop's promotion is never visible to another — and `countRedemption` is
 * a single atomic statement rather than a read-modify-write, because two orders
 * placed in the same instant must both be counted.
 * Layer: infrastructure.
 */

import type { ResourceDefinition } from '@deservefirst/contracts';

import { Binder, writerFor } from '../../../core/database/bind';
import { SqlAggregateRepository } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';
import type { Discount, DiscountKind, DiscountStatus } from '../domain';

interface DiscountRow extends Record<string, unknown> {
  id: string;
  code: string;
  kind: string;
  value: number;
  currency: string | null;
  status: string;
  starts_at: Date | string | null;
  ends_at: Date | string | null;
  minimum_subtotal_minor: number | null;
  usage_limit: number | null;
  usage_count: number | null;
  version: number;
}

export class SqlDiscountRepository extends SqlAggregateRepository<Discount, DiscountRow> {
  protected readonly tableName = 'discounts';
  protected readonly operation = 'discounts.codes';

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    protected readonly resource: ResourceDefinition,
  ) {
    super(executor, dialect);
  }

  protected toDomain(row: DiscountRow): Discount {
    return {
      id: row.id,
      code: String(row.code ?? ''),
      kind: String(row.kind ?? 'percentage') as DiscountKind,
      value: Number(row.value ?? 0),
      currency: row.currency === null || row.currency === undefined ? null : String(row.currency),
      status: String(row.status ?? 'draft') as DiscountStatus,
      startsAt: row.starts_at ? new Date(row.starts_at as string) : null,
      endsAt: row.ends_at ? new Date(row.ends_at as string) : null,
      minimumSubtotalMinor:
        row.minimum_subtotal_minor === null || row.minimum_subtotal_minor === undefined
          ? null
          : Number(row.minimum_subtotal_minor),
      usageLimit:
        row.usage_limit === null || row.usage_limit === undefined ? null : Number(row.usage_limit),
      usageCount: Number(row.usage_count ?? 0),
      version: Number(row.version ?? 1),
    };
  }

  protected toColumns(entity: Discount): Record<string, unknown> {
    return {
      code: entity.code,
      kind: entity.kind,
      value: entity.value,
      currency: entity.currency,
      status: entity.status,
      starts_at: entity.startsAt,
      ends_at: entity.endsAt,
      minimum_subtotal_minor: entity.minimumSubtotalMinor,
      usage_limit: entity.usageLimit,
      usage_count: entity.usageCount,
    };
  }

  async findByCode(code: string): Promise<Discount | null> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${q('discounts')}
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('discounts.byCode').storeId as string)}
          AND ${q('code')} = ${bind.add(code)}
          AND ${q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<DiscountRow>(statement.sql, statement.parameters);
    return rows[0] ? this.toDomain(rows[0]) : null;
  }

  /**
   * One statement, and the limit is part of the WHERE.
   *
   * A read-modify-write would let two orders placed in the same instant both
   * read the same count and both write it back — the last-of-ten code being
   * used eleven times. Incrementing in the database, guarded by the limit,
   * means the eleventh affects no row.
   *
   * **Returns whether it counted**, and the caller must act on it. A guard that
   * nobody reads the answer of is not a guard: the eleventh order would simply
   * proceed at the discounted total with the count sitting still at ten, which
   * looks tidier in the admin than the over-redemption it is hiding.
   */
  async countRedemption(id: string): Promise<boolean> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${q('discounts')}
        SET ${q('usage_count')} = ${q('usage_count')} + 1,
            ${q('updated_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('discounts.redeem').storeId as string)}
          AND ${q('id')} = ${bind.add(id)}
          AND (${q('usage_limit')} IS NULL OR ${q('usage_count')} < ${q('usage_limit')})`;
    const statement = bind.finish(sql);
    const result = await writerFor(this.executor, 'discounts.countRedemption').execute(
      statement.sql,
      statement.parameters,
    );
    return result.affectedRows > 0;
  }

  /**
   * Gives back a use that was claimed for an order which never came to exist.
   *
   * Floored at zero rather than trusted: a decrement that could run below zero
   * would turn a bug in a caller into a code that can be used more times than
   * the merchant ever allowed, which is the exact failure `countRedemption`
   * exists to prevent.
   */
  async releaseRedemption(id: string): Promise<void> {
    const q = (name: string) => this.dialect.quoteIdentifier(name);
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${q('discounts')}
        SET ${q('usage_count')} = ${q('usage_count')} - 1,
            ${q('updated_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${q('store_id')} = ${bind.add(requireStoreContext('discounts.release').storeId as string)}
          AND ${q('id')} = ${bind.add(id)}
          AND ${q('usage_count')} > 0`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'discounts.releaseRedemption').execute(
      statement.sql,
      statement.parameters,
    );
  }
}
