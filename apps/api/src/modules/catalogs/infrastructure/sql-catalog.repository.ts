/**
 * Catalogs · infrastructure/sql-catalog.repository.ts
 * The organisation's catalogs.
 *
 * Scoped by `organization_id` rather than `store_id`, which is the whole reason
 * this table exists on the Dev Dashboard: a catalog outlives any one client
 * store and can be offered to several. Every statement carries the boundary —
 * an unscoped read here would show one agency another's offers.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { Catalog, CatalogItem, CatalogStatus } from '../domain';

interface Row extends Record<string, unknown> {}

export class SqlCatalogRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly organizationId: string,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private toCatalog(row: Row): Catalog {
    return {
      id: String(row.id),
      name: String(row.name ?? ''),
      handle: String(row.handle ?? ''),
      description: String(row.description ?? ''),
      status: String(row.status ?? 'draft') as CatalogStatus,
      createdAt: new Date(String(row.created_at ?? new Date().toISOString())).toISOString(),
      updatedAt: new Date(String(row.updated_at ?? new Date().toISOString())).toISOString(),
    };
  }

  async list(options: { status?: CatalogStatus } = {}): Promise<readonly Catalog[]> {
    const bind = new Binder(this.dialect);
    const where = [
      `${this.q('organization_id')} = ${bind.add(this.organizationId)}`,
      `${this.q('deleted_at')} IS NULL`,
    ];
    if (options.status) where.push(`${this.q('status')} = ${bind.add(options.status)}`);

    const sql = `SELECT * FROM ${this.q('catalogs')}
        WHERE ${where.join(' AND ')}
        ORDER BY ${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toCatalog(row));
  }

  async get(id: string): Promise<Catalog | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('catalogs')}
        WHERE ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('organization_id')} = ${bind.add(this.organizationId)}
          AND ${this.q('deleted_at')} IS NULL LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toCatalog(rows[0]) : null;
  }

  /** Every handle already in use here, so a new one can avoid them. */
  async handles(): Promise<readonly string[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('handle')} FROM ${this.q('catalogs')}
        WHERE ${this.q('organization_id')} = ${bind.add(this.organizationId)}`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    // Deleted rows are included on purpose: their handle may still be in a link
    // somebody saved, so reusing it would point at a different catalog.
    return rows.map((row) => String(row.handle ?? '')).filter(Boolean);
  }

  async insert(catalog: Omit<Catalog, 'createdAt' | 'updatedAt'>): Promise<Catalog> {
    const writer = writerFor(this.executor, 'creating a catalog');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('catalogs')}
        (${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('name')}, ${this.q('description')}, ${this.q('status')})
      VALUES (${bind.add(catalog.id)}, ${bind.add(this.organizationId)}, ${bind.add(catalog.handle)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(catalog.name)}, ${bind.add(catalog.description)}, ${bind.add(catalog.status)})`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);

    const created = await this.get(catalog.id);
    if (!created) throw new Error('The catalog vanished immediately after it was written.');
    return created;
  }

  async update(
    id: string,
    changes: { name?: string; description?: string; status?: CatalogStatus },
  ): Promise<void> {
    const writer = writerFor(this.executor, 'updating a catalog');
    const bind = new Binder(this.dialect);

    const sets: string[] = [`${this.q('updated_at')} = ${bind.add(new Date())}`];
    if (changes.name !== undefined) sets.push(`${this.q('name')} = ${bind.add(changes.name)}`);
    if (changes.description !== undefined) {
      sets.push(`${this.q('description')} = ${bind.add(changes.description)}`);
    }
    if (changes.status !== undefined) sets.push(`${this.q('status')} = ${bind.add(changes.status)}`);

    const sql = `UPDATE ${this.q('catalogs')} SET ${sets.join(', ')}
        WHERE ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('organization_id')} = ${bind.add(this.organizationId)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /**
   * Soft delete. A catalog that was offered to a merchant is part of what they
   * were told; the row stays so the history can still be read.
   */
  async softDelete(id: string): Promise<void> {
    const writer = writerFor(this.executor, 'deleting a catalog');
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('catalogs')} SET ${this.q('deleted_at')} = ${bind.add(new Date())}
        WHERE ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('organization_id')} = ${bind.add(this.organizationId)}`;
    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  nextId(): string {
    return randomUUID();
  }
}

/**
 * The lines inside a partner's catalogs.
 *
 * Organisation-scoped like the catalogs themselves, and every statement carries
 * `organization_id` for the same reason every store-scoped one carries
 * `store_id`: without it, one partner's offer is readable by the next.
 */
export class SqlCatalogItemRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly organizationId: string,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private toItem(row: Row): CatalogItem {
    const text = (value: unknown) =>
      value === null || value === undefined || String(value).trim() === '' ? null : String(value);

    return {
      id: String(row.id),
      catalogId: String(row.catalog_id),
      title: String(row.title ?? ''),
      sku: text(row.sku),
      priceAmount: text(row.price_amount),
      priceCurrency: text(row.price_currency),
      note: text(row.note),
    };
  }

  async forCatalog(catalogId: string): Promise<readonly CatalogItem[]> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('catalog_items')}
        WHERE ${this.q('organization_id')} = ${bind.add(this.organizationId)}
          AND ${this.q('catalog_id')} = ${bind.add(catalogId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY ${this.q('created_at')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows.map((row) => this.toItem(row));
  }

  async insert(item: CatalogItem): Promise<CatalogItem> {
    const writer = writerFor(this.executor, 'adding a catalog line');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('catalog_items')}
        (${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('catalog_id')}, ${this.q('title')}, ${this.q('sku')},
         ${this.q('price_amount')}, ${this.q('price_currency')}, ${this.q('note')})
      VALUES (${bind.add(item.id)}, ${bind.add(this.organizationId)}, ${bind.add(null)},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(item.catalogId)}, ${bind.add(item.title)}, ${bind.add(item.sku)},
              ${bind.add(item.priceAmount)}, ${bind.add(item.priceCurrency)}, ${bind.add(item.note)})`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
    return item;
  }

  /**
   * Soft, like every delete here.
   *
   * Returns whether anything matched, so removing a line from another
   * organisation's catalog answers "not found" rather than reporting success.
   */
  async remove(catalogId: string, itemId: string): Promise<boolean> {
    const writer = writerFor(this.executor, 'removing a catalog line');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('catalog_items')}
        SET ${this.q('deleted_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${this.q('organization_id')} = ${bind.add(this.organizationId)}
          AND ${this.q('catalog_id')} = ${bind.add(catalogId)}
          AND ${this.q('id')} = ${bind.add(itemId)}
          AND ${this.q('deleted_at')} IS NULL`;

    const statement = bind.finish(sql);
    const { affectedRows } = await writer.execute(statement.sql, statement.parameters);
    return affectedRows > 0;
  }
}

/**
 * Who took a catalog, and when.
 *
 * Its own repository rather than a method on the items one, because it answers
 * a different question for a different reader: the partner asking which of
 * their clients accepted an offer. Organisation-scoped like everything else
 * here — a partner reads their own acceptances and nobody else's.
 */
export class SqlCatalogAdoptionRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly organizationId: string,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  /**
   * Records one acceptance.
   *
   * Written after the products exist, deliberately: this row says "a merchant
   * took this and got these", and writing it first would leave a record of an
   * import that may not have happened. A failure here loses the partner's
   * notification, not the merchant's products — the right way round, since the
   * products are the thing somebody paid attention to.
   */
  async record(input: {
    catalogId: string;
    storeId: string;
    storeName: string | null;
    createdCount: number;
    skippedCount: number;
    repricedCount: number;
  }): Promise<void> {
    const writer = writerFor(this.executor, 'recording a catalog adoption');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q('catalog_adoptions')}
        (${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')},
         ${this.q('created_at')}, ${this.q('updated_at')}, ${this.q('version')},
         ${this.q('catalog_id')}, ${this.q('store_id')}, ${this.q('store_name')},
         ${this.q('created_count')}, ${this.q('skipped_count')}, ${this.q('repriced_count')})
      VALUES (${bind.add(`adopt_${randomUUID().replace(/-/g, '')}`)},
              ${bind.add(this.organizationId)}, ${bind.add(randomUUID())},
              CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1,
              ${bind.add(input.catalogId)}, ${bind.add(input.storeId)},
              ${bind.add(input.storeName)},
              ${bind.add(input.createdCount)}, ${bind.add(input.skippedCount)},
              ${bind.add(input.repricedCount)})`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }

  /** Every acceptance of one catalog, newest first. */
  async forCatalog(catalogId: string): Promise<
    readonly {
      storeId: string;
      storeName: string | null;
      createdCount: number;
      skippedCount: number;
      repricedCount: number;
      adoptedAt: string;
    }[]
  > {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q('catalog_adoptions')}
        WHERE ${this.q('organization_id')} = ${bind.add(this.organizationId)}
          AND ${this.q('catalog_id')} = ${bind.add(catalogId)}
        ORDER BY ${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

    return rows.map((row) => ({
      storeId: String(row.store_id),
      storeName:
        row.store_name === null || row.store_name === undefined ? null : String(row.store_name),
      createdCount: Number(row.created_count ?? 0),
      skippedCount: Number(row.skipped_count ?? 0),
      repricedCount: Number(row.repriced_count ?? 0),
      adoptedAt: new Date(String(row.created_at ?? new Date().toISOString())).toISOString(),
    }));
  }
}
