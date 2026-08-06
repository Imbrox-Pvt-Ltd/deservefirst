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

import { Binder, writerFor } from '../../../core/database/bind';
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
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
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
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('offline_shipping_rates')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('price_amount_minor')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toRate(row));
  }

  async get(id: string): Promise<OfflineRate | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('offline_shipping_rates')}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
          AND ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('deleted_at')} IS NULL LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toRate(rows[0]) : null;
  }

  async create(rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate> {
    const writer = writerFor(this.executor, 'creating a delivery rate');
    const id = `osr_${randomUUID().replace(/-/g, '')}`;
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('offline_shipping_rates')}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('code')}, ${this.q('name')}, ${this.q('description')}, ${this.q('basis')},
         ${this.q('price_amount_minor')}, ${this.q('price_currency')}, ${this.q('countries')},
         ${this.q('min_value')}, ${this.q('max_value')}, ${this.q('active')},
         ${this.q('published_channels')})
      VALUES (${bind.add(id)}, ${bind.add(this.storeId)}, ${bind.add(`${rate.code}-${id.slice(-8)}`)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(rate.code)}, ${bind.add(rate.name)}, ${bind.add(rate.description)},
              ${bind.add(rate.basis)}, ${bind.add(rate.priceMinor)}, 'USD',
              ${bind.add(JSON.stringify(rate.countries))},
              ${bind.add(rate.min)}, ${bind.add(rate.max)}, ${bind.add(rate.active ? 1 : 0)},
              '[]')`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return { id, ...rate };
  }

  async update(id: string, rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate> {
    const writer = writerFor(this.executor, 'updating a delivery rate');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('offline_shipping_rates')}
        SET ${this.q('code')} = ${bind.add(rate.code)},
            ${this.q('name')} = ${bind.add(rate.name)},
            ${this.q('description')} = ${bind.add(rate.description)},
            ${this.q('basis')} = ${bind.add(rate.basis)},
            ${this.q('price_amount_minor')} = ${bind.add(rate.priceMinor)},
            ${this.q('countries')} = ${bind.add(JSON.stringify(rate.countries))},
            ${this.q('min_value')} = ${bind.add(rate.min)},
            ${this.q('max_value')} = ${bind.add(rate.max)},
            ${this.q('active')} = ${bind.add(rate.active ? 1 : 0)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
      WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
        AND ${this.q('id')} = ${bind.add(id)}`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return { id, ...rate };
  }

  async remove(id: string): Promise<void> {
    const writer = writerFor(this.executor, 'removing a delivery rate');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('offline_shipping_rates')}
        SET ${this.q('deleted_at')} = CURRENT_TIMESTAMP(3)
      WHERE ${this.q('store_id')} = ${bind.add(this.storeId)}
        AND ${this.q('id')} = ${bind.add(id)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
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
