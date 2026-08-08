/**
 * Content · infrastructure/sql-seo.repository.ts
 * The search-listing fields for a page.
 *
 * The table has existed since the entity declared `toolkit: { seo: true }` —
 * the platform provisions `pages_seo` for any SEO-eligible entity, with the
 * columns core's `SeoFields` describes. Nothing had ever written a row to it.
 * So this is not a new capability; it is the wiring the capability was waiting
 * for, which is why there is no migration here.
 *
 * One row per page, enforced by the toolkit's own unique index on
 * (store_id, owner_id) — so the write is an upsert rather than an insert that
 * has to check first and race.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { Binder, writerFor } from '../../../core/database/bind';
import { requireStoreContext } from '../../../core/tenant-context';
import { EMPTY_SEO, type SeoFields } from '../../../core/entity-toolkit';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';

interface Row extends Record<string, unknown> {}

export class SqlSeoRepository {
  constructor(
    private readonly executor: QueryExecutor,
    /** The owning entity's satellite table, e.g. `pages_seo`. */
    private readonly tableName: string,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  /**
   * The store from the ambient request context, exactly as every other
   * repository resolves it. Taking it at construction would let a service built
   * in one request write in another's boundary.
   */
  private storeId(): string {
    return requireStoreContext('content.pages.seo').storeId as string;
  }

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private toFields(row: Row): SeoFields {
    return {
      title: row.title === null || row.title === undefined ? null : String(row.title),
      description:
        row.description === null || row.description === undefined ? null : String(row.description),
      canonicalUrl:
        row.canonical_url === null || row.canonical_url === undefined
          ? null
          : String(row.canonical_url),
      ogImageUrl:
        row.og_image_url === null || row.og_image_url === undefined
          ? null
          : String(row.og_image_url),
      noIndex: row.no_index === 1 || row.no_index === true,
      noFollow: row.no_follow === 1 || row.no_follow === true,
    };
  }

  /**
   * A page with no row yet reads as empty rather than as missing.
   *
   * Every page predates this wiring, so "no row" is the normal case and not an
   * error. `EMPTY_SEO` is what the preview builder falls back from.
   */
  async get(ownerId: string): Promise<SeoFields> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT * FROM ${this.q(this.tableName)}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('owner_id')} = ${bind.add(ownerId)} LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    return rows[0] ? this.toFields(rows[0]) : EMPTY_SEO;
  }

  /** Several pages at once, for a list that shows which ones are configured. */
  async forOwners(ownerIds: readonly string[]): Promise<ReadonlyMap<string, SeoFields>> {
    const out = new Map<string, SeoFields>();
    if (ownerIds.length === 0) return out;

    const bind = new Binder(this.dialect);
    const placeholders = ownerIds.map((id) => bind.add(id)).join(', ');
    const sql = `SELECT * FROM ${this.q(this.tableName)}
        WHERE ${this.q('store_id')} = ${bind.add(this.storeId())}
          AND ${this.q('owner_id')} IN (${placeholders})`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    for (const row of rows) out.set(String(row.owner_id), this.toFields(row));
    return out;
  }

  /**
   * Upsert, because the toolkit's unique index says there is at most one row per
   * owner and a read-then-write would race two saves into a constraint error.
   */
  async put(ownerId: string, fields: SeoFields): Promise<void> {
    const writer = writerFor(this.executor, 'saving a search listing');
    const bind = new Binder(this.dialect);

    const sql = `INSERT INTO ${this.q(this.tableName)}
        (${this.q('id')}, ${this.q('store_id')}, ${this.q('owner_id')},
         ${this.q('title')}, ${this.q('description')}, ${this.q('canonical_url')},
         ${this.q('og_image_url')}, ${this.q('no_index')}, ${this.q('no_follow')})
      VALUES (${bind.add(randomUUID())}, ${bind.add(this.storeId())}, ${bind.add(ownerId)},
              ${bind.add(fields.title)}, ${bind.add(fields.description)},
              ${bind.add(fields.canonicalUrl)}, ${bind.add(fields.ogImageUrl)},
              ${bind.add(fields.noIndex ? 1 : 0)}, ${bind.add(fields.noFollow ? 1 : 0)})
      ON DUPLICATE KEY UPDATE
        ${this.q('title')} = VALUES(${this.q('title')}),
        ${this.q('description')} = VALUES(${this.q('description')}),
        ${this.q('canonical_url')} = VALUES(${this.q('canonical_url')}),
        ${this.q('og_image_url')} = VALUES(${this.q('og_image_url')}),
        ${this.q('no_index')} = VALUES(${this.q('no_index')}),
        ${this.q('no_follow')} = VALUES(${this.q('no_follow')})`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }
}
