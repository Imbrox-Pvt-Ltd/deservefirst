/**
 * Billing · infrastructure/index.ts
 * Storage for charges.
 *
 * Money is two columns — minor units and currency — because that is how the
 * schema builder stores the `money` field type, and because a single decimal
 * column is the mistake §15.2 exists to prevent.
 * Layer: infrastructure.
 */

import type { Money, StoreId } from '@deservefirst/contracts';
import { money } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import { Query } from '../../core/query';
import { requireStoreContext } from '../../core/tenant-context';
import { moneyColumnNames } from '../../core/entity-toolkit/column-mapping';
import type { AppCharge } from '../domain/charge';

/**
 * Column names from the platform's own helper, not written out here.
 *
 * The schema builder uses it to CREATE these columns; writing the names a
 * second time is how a repository ends up selecting a column that does not
 * exist — which is exactly what happened on the first run of this file.
 */
const PRICE = moneyColumnNames('price');
const CAP = moneyColumnNames('cappedAmount');
const USED = moneyColumnNames('balanceUsed');

interface ChargeRow extends Record<string, unknown> {
  id: string;
  app_id: string;
  store_id: string;
  kind: string;
  name: string;
  status: string;
  interval: string | null;
  trial_days: number | null;
  activated_at: Date | null;
  current_period_end: Date | null;
  cancelled_at: Date | null;
  is_test: number | boolean | null;
  version: number;
}

/** A money pair back into a value object; missing means zero in the fallback. */
function toMoney(amount: unknown, currency: unknown, fallback: string): Money {
  return money(BigInt(String(amount ?? '0')), String(currency ?? fallback));
}

export class SqlChargeRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * `app_charges` is store-scoped — a charge is one merchant agreeing to one
     * amount — so the tenant reaches the WHERE of every read and update here,
     * and the VALUES of the insert.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['app_charges'],
    }),
  ) {}

  private storeId(): string {
    return requireStoreContext('billing.charges').storeId;
  }

  private charges() {
    this.storeId();
    return this.query.table<ChargeRow>('app_charges');
  }

  private toDomain(row: ChargeRow): AppCharge {
    const currency = String(row[PRICE.currency] ?? 'USD');
    return {
      id: row.id,
      appId: row.app_id,
      storeId: row.store_id,
      kind: row.kind as AppCharge['kind'],
      name: row.name,
      status: row.status as AppCharge['status'],
      price: toMoney(row[PRICE.amount], row[PRICE.currency], currency),
      interval: (row.interval as AppCharge['interval']) ?? null,
      cappedAmount:
        row[CAP.amount] === null || row[CAP.amount] === undefined
          ? null
          : toMoney(row[CAP.amount], row[CAP.currency], currency),
      balanceUsed: toMoney(row[USED.amount], row[USED.currency], currency),
      trialDays: Number(row.trial_days ?? 0),
      activatedAt: row.activated_at,
      currentPeriodEnd: row.current_period_end,
      cancelledAt: row.cancelled_at,
      isTest: Boolean(row.is_test),
      version: Number(row.version),
    };
  }

  private columns(charge: AppCharge): Record<string, unknown> {
    return {
      kind: charge.kind,
      name: charge.name,
      status: charge.status,
      [PRICE.amount]: charge.price.amountMinor.toString(),
      [PRICE.currency]: charge.price.currency,
      interval: charge.interval,
      [CAP.amount]: charge.cappedAmount?.amountMinor.toString() ?? null,
      [CAP.currency]: charge.cappedAmount?.currency ?? null,
      [USED.amount]: charge.balanceUsed.amountMinor.toString(),
      [USED.currency]: charge.balanceUsed.currency,
      trial_days: charge.trialDays,
      activated_at: charge.activatedAt,
      current_period_end: charge.currentPeriodEnd,
      cancelled_at: charge.cancelledAt,
      is_test: charge.isTest,
    };
  }

  async findById(id: string): Promise<AppCharge | null> {
    const row = await this.charges().where('id', id).whereNull('deleted_at').first();
    return row ? this.toDomain(row) : null;
  }

  /**
   * `forStore` takes the store explicitly and is called from billing jobs that
   * run outside a request, so it goes through the adapter's `forStore` rather
   * than the ambient context — the same tenant, in the same two places, from
   * the caller's word instead of a request that does not exist.
   */
  async forStore(storeId: StoreId): Promise<readonly AppCharge[]> {
    const rows = await this.query
      .forStore(storeId as unknown as string)
      .table<ChargeRow>('app_charges')
      .whereNull('deleted_at')
      .orderBy('created_at', 'DESC')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async forApp(appId: string, storeId: StoreId): Promise<readonly AppCharge[]> {
    const rows = await this.query
      .forStore(storeId as unknown as string)
      .table<ChargeRow>('app_charges')
      .where('app_id', appId)
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => this.toDomain(row));
  }

  async insert(charge: AppCharge): Promise<void> {
    /**
     * The charge names its own store, and the adapter checks it against the
     * one in context rather than trusting it — a charge written into another
     * merchant's store is a bill they did not agree to.
     */
    await this.charges().insert([
      {
        id: charge.id,
        handle: charge.id,
        store_id: charge.storeId,
        app_id: charge.appId,
        ...(this.columns(charge) as Record<string, never>),
        version: charge.version,
      },
    ]);
  }

  /**
   * Version-checked. Returns whether this caller won.
   *
   * Two concurrent usage records would otherwise read the same balance and the
   * second would overwrite the first — billing for one of two things that
   * happened.
   */
  async save(charge: AppCharge, expectedVersion: number): Promise<boolean> {
    const affected = await this.charges()
      .where('id', charge.id)
      .where('version', expectedVersion)
      .update({ ...(this.columns(charge) as Record<string, never>), version: charge.version });
    return affected > 0;
  }
}
