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

import { SqlAggregateRepository } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { add, col, compare, isNull, now, or, sub, type Query } from '../../../core/query';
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
    /** The Query Adapter, for the three statements that decide a redemption. */
    private readonly query: Query,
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

  /**
   * A discount by its code — the lookup a shopper's typed code becomes.
   *
   * Store-scoped by the adapter rather than by this method remembering it
   * (§4.10), so one shop's promotion is never visible to another.
   */
  async findByCode(code: string): Promise<Discount | null> {
    const row = await this.query
      .table<DiscountRow>(this.tableName)
      .where('code', code)
      .whereNull('deleted_at')
      .first();

    return row ? this.toDomain(row) : null;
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
   * proceed at the discounted total with the count sitting still at ten.
   *
   * Written through the Query Adapter (ADR 0007) — the claim/release pattern
   * §4.10.2 names, expressed without a dialect spelling in this module.
   */
  async countRedemption(id: string): Promise<boolean> {
    const affected = await this.query
      .table(this.tableName)
      .where('id', id)
      .whereCondition(
        or(isNull(col('usage_limit')), compare(col('usage_count'), '<', col('usage_limit'))),
      )
      .update({
        usage_count: add(col('usage_count'), 1),
        updated_at: now(),
      });

    return affected > 0;
  }

  /**
   * Gives back a use that was claimed for an order which never came to exist.
   *
   * Floored at zero rather than trusted: a decrement that could run below zero
   * would turn a bug in a caller into a code usable more times than the
   * merchant ever allowed — the exact failure `countRedemption` prevents.
   */
  async releaseRedemption(id: string): Promise<void> {
    await this.query
      .table(this.tableName)
      .where('id', id)
      .where('usage_count', '>', 0)
      .update({
        usage_count: sub(col('usage_count'), 1),
        updated_at: now(),
      });
  }
}
