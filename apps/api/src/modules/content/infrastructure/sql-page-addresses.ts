/**
 * Content · infrastructure/sql-page-addresses.ts
 * Who answers at `/pages/{address}`: a page, a translation of one, or the list
 * of a content type.
 *
 * Three tables share one set of addresses and no index covers them all, so
 * each writer asks here first.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { and, col, compare, isNull, or, Query } from '../../../core/query';
import type { PageAddresses, TypeAddresses } from '../application';

type Row = Record<string, unknown>;

export class SqlPageAddresses implements TypeAddresses, PageAddresses {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['pages', 'pages_translations', 'metaobject_definitions'],
    });
  }

  /** The page a type cannot share its address with, by its title. Drafts count: publishing one would hide the list. */
  async takenBy(address: string): Promise<string | null> {
    const page = await this.query
      .table<Row>('pages')
      .select('title')
      .where('handle', address)
      .whereNull('deleted_at')
      .first();
    if (page) return String(page.title);
    const translated = await this.query
      .table<Row>('pages_translations', { alias: 't' })
      .select('p.title')
      .join('pages', and(compare(col('p.id'), '=', col('t.owner_id')), compare(col('p.store_id'), '=', col('t.store_id'))), 'p')
      .where('t.field', 'handle')
      .where('t.value', address)
      .whereNull('p.deleted_at')
      .first();
    return translated ? String(translated.title) : null;
  }

  async typeAt(address: string): Promise<string | null> {
    const type = await this.query
      .table<Row>('metaobject_definitions')
      .select('name')
      .where('address', address)
      .whereNull('deleted_at')
      .first();
    return type ? String(type.name) : null;
  }

  /** The types readers can open pages of, by name, for the admin's menu. */
  async typesWithPages(storeId: string, limit: number): Promise<readonly { readonly id: string; readonly type: string; readonly name: string }[]> {
    const rows = await this.query
      .forStore(storeId)
      .table<Row>('metaobject_definitions')
      .select('id', 'type', 'name')
      .where('has_pages', true)
      .whereNotNull('address')
      .whereCondition(or(isNull(col('on_storefront')), compare(col('on_storefront'), '=', true)))
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .orderBy('id', 'ASC')
      .limit(limit)
      .get();
    return rows.map(({ id, type, name }) => ({ id: String(id), type: String(type), name: String(name) }));
  }

  async typesStarting(prefix: string): Promise<ReadonlySet<string>> {
    const rows = await this.query
      .table<Row>('metaobject_definitions')
      .select('address')
      .whereContains('address', prefix)
      .whereNull('deleted_at')
      .get();
    return new Set(rows.map(({ address }) => String(address)).filter((address) => address.startsWith(prefix)));
  }
}
