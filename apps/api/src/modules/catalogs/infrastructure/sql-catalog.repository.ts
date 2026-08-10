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

import { Query, now } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import type { Catalog, CatalogItem, CatalogStatus } from '../domain';

interface Row extends Record<string, unknown> {}

export class SqlCatalogRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly organizationId: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * ORGANISATION-scoped, and declared as such: a catalog belongs to the
     * partner agency that wrote it, never to a store. The adapter injects
     * `organization_id` from this list exactly as it injects `store_id`
     * elsewhere, so no statement below names the boundary by hand.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [],
      organizationScopedTables: ['catalogs'],
    }),
  ) {}

  private catalogs() {
    return this.query.forOrganization(this.organizationId).table<Row>('catalogs');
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
    const query = this.catalogs().whereNull('deleted_at');
    if (options.status) query.where('status', options.status);

    const rows = await query.orderBy('created_at', 'DESC').get();
    return rows.map((row) => this.toCatalog(row));
  }

  async get(id: string): Promise<Catalog | null> {
    const row = await this.catalogs().where('id', id).whereNull('deleted_at').first();
    return row ? this.toCatalog(row) : null;
  }

  /** Every handle already in use here, so a new one can avoid them. */
  async handles(): Promise<readonly string[]> {
    const rows = await this.catalogs().select('handle').get();
    // Deleted rows are included on purpose: their handle may still be in a link
    // somebody saved, so reusing it would point at a different catalog.
    return rows.map((row) => String(row.handle ?? '')).filter(Boolean);
  }

  async insert(catalog: Omit<Catalog, 'createdAt' | 'updatedAt'>): Promise<Catalog> {
    await this.catalogs().insert([
      {
        id: catalog.id,
        handle: catalog.handle,
        created_at: now(),
        updated_at: now(),
        version: 1,
        name: catalog.name,
        description: catalog.description,
        status: catalog.status,
      },
    ]);

    const created = await this.get(catalog.id);
    if (!created) throw new Error('The catalog vanished immediately after it was written.');
    return created;
  }

  async update(
    id: string,
    changes: { name?: string; description?: string; status?: CatalogStatus },
  ): Promise<void> {
    /**
     * Only the fields the caller sent. `undefined` means "not mentioned" and
     * must not become a write of null — a PATCH that omitted `description`
     * would otherwise erase it.
     */
    const assignments: Record<string, string | Date> = { updated_at: new Date() };
    if (changes.name !== undefined) assignments.name = changes.name;
    if (changes.description !== undefined) assignments.description = changes.description;
    if (changes.status !== undefined) assignments.status = changes.status;

    await this.catalogs().where('id', id).update(assignments);
  }

  /**
   * Soft delete. A catalog that was offered to a merchant is part of what they
   * were told; the row stays so the history can still be read.
   */
  async softDelete(id: string): Promise<void> {
    await this.catalogs().where('id', id).update({ deleted_at: new Date() });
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
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [],
      organizationScopedTables: ['catalog_items'],
    }),
  ) {}

  private items() {
    return this.query.forOrganization(this.organizationId).table<Row>('catalog_items');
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
    const rows = await this.items()
      .where('catalog_id', catalogId)
      .whereNull('deleted_at')
      .orderBy('created_at', 'ASC')
      .get();
    return rows.map((row) => this.toItem(row));
  }

  async insert(item: CatalogItem): Promise<CatalogItem> {
    await this.items().insert([
      {
        id: item.id,
        handle: null,
        created_at: now(),
        updated_at: now(),
        version: 1,
        catalog_id: item.catalogId,
        title: item.title,
        sku: item.sku,
        price_amount: item.priceAmount,
        price_currency: item.priceCurrency,
        note: item.note,
      },
    ]);
    return item;
  }

  /**
   * Soft, like every delete here.
   *
   * Returns whether anything matched, so removing a line from another
   * organisation's catalog answers "not found" rather than reporting success.
   */
  async remove(catalogId: string, itemId: string): Promise<boolean> {
    const affectedRows = await this.items()
      .where('catalog_id', catalogId)
      .where('id', itemId)
      .whereNull('deleted_at')
      .update({ deleted_at: now() });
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
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [],
      organizationScopedTables: ['catalog_adoptions'],
    }),
  ) {}

  private adoptions() {
    return this.query.forOrganization(this.organizationId).table<Row>('catalog_adoptions');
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
    await this.adoptions().insert([
      {
        id: `adopt_${randomUUID().replace(/-/g, '')}`,
        handle: randomUUID(),
        created_at: now(),
        updated_at: now(),
        version: 1,
        catalog_id: input.catalogId,
        // The merchant's store id is DATA here, not a scope: this row belongs
        // to the partner's organisation and records which store accepted.
        store_id: input.storeId,
        store_name: input.storeName,
        created_count: input.createdCount,
        skipped_count: input.skippedCount,
        repriced_count: input.repricedCount,
      },
    ]);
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
    const rows = await this.adoptions()
      .where('catalog_id', catalogId)
      .orderBy('created_at', 'DESC')
      .get();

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
