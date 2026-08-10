/**
 * Delivery · infrastructure/sql-offline-rate.repository.ts
 * Storing the rates a merchant sets.
 *
 * A thin repository on purpose: every rule about what a rate may be lives in
 * the domain and runs before anything reaches here. This file's only judgement
 * is that a delete is a soft delete — a rate removed while a customer is
 * mid-checkout must still resolve when their order is placed, or the placement
 * refuses a quote nobody can look up.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Query, add, col, now } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { OfflineRateService } from '../api/delivery.controller';
import type { OfflineRate } from '../domain';

interface Row extends Record<string, unknown> {}

export class SqlOfflineRateRepository implements OfflineRateService {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly storeId: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * Built per store by the composition root, so the tenant is a constructor
     * argument rather than an ambient one — `forStore` supplies it to the same
     * two places a request context would.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: ['offline_shipping_rates'],
    }),
  ) {}

  private rates() {
    return this.query.forStore(this.storeId).table<Row>('offline_shipping_rates');
  }

  private toRate(row: Row): OfflineRate {
    return {
      id: String(row.id),
      code: String(row.code ?? ''),
      name: String(row.name ?? ''),
      description: String(row.description ?? ''),
      basis: String(row.basis ?? 'flat') as OfflineRate['basis'],
      priceMinor: Number(row.price_amount_minor ?? 0),
      countries: parseCodes(row.countries),
      min: row.min_value === null || row.min_value === undefined ? null : Number(row.min_value),
      max: row.max_value === null || row.max_value === undefined ? null : Number(row.max_value),
      active: row.active === 1 || row.active === true,
    };
  }

  async list(): Promise<readonly OfflineRate[]> {
    const rows = await this.rates()
      .whereNull('deleted_at')
      .orderBy('price_amount_minor', 'ASC')
      .get();
    return rows.map((row) => this.toRate(row));
  }

  async get(id: string): Promise<OfflineRate | null> {
    const row = await this.rates().where('id', id).whereNull('deleted_at').first();
    return row ? this.toRate(row) : null;
  }

  async create(rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate> {
    const id = `osr_${randomUUID().replace(/-/g, '')}`;
    await this.rates().insert([
      {
        id,
        handle: `${rate.code}-${id.slice(-8)}`,
        created_at: now(),
        updated_at: now(),
        version: 1,
        price_currency: 'USD',
        published_channels: '[]',
        ...this.columnsOf(rate),
      },
    ]);
    return { id, ...rate };
  }

  async update(id: string, rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate> {
    await this.rates()
      .where('id', id)
      .update({ ...this.columnsOf(rate), updated_at: now(), version: add(col('version'), 1) });
    return { id, ...rate };
  }

  /** The columns a create and an update both write — one list, not two. */
  private columnsOf(rate: Omit<OfflineRate, 'id'>): Record<string, string | number | null> {
    return {
      code: rate.code,
      name: rate.name,
      description: rate.description,
      basis: rate.basis,
      price_amount_minor: rate.priceMinor,
      countries: JSON.stringify(rate.countries),
      min_value: rate.min,
      max_value: rate.max,
      active: rate.active ? 1 : 0,
    };
  }

  async remove(id: string): Promise<void> {
    await this.rates().where('id', id).update({ deleted_at: now() });
  }
}

function parseCodes(value: unknown): string[] {
  const raw = typeof value === 'string' ? safeJson(value) : value;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => String(entry ?? '').trim().toUpperCase())
    .filter((entry) => /^[A-Z]{2}$/.test(entry));
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
