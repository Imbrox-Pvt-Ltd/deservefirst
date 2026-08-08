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
import type { Catalog, CatalogStatus } from '../domain';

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
