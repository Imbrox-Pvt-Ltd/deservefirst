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

import { Query } from '../../../core/query';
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
    /**
     * The satellite table is store-scoped, so the tenant reaches the WHERE of
     * both reads and the VALUES of the upsert. The table NAME is a constructor
     * argument — one instance per owning entity — so the scoped list is built
     * from it rather than written out.
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [tableName],
    }),
  ) {}

  /**
   * The store from the ambient request context, exactly as every other
   * repository resolves it. Taking it at construction would let a service built
   * in one request write in another's boundary.
   */
  private storeId(): string {
    return requireStoreContext('content.pages.seo').storeId as string;
  }

  private listings() {
    this.storeId();
    return this.query.table<Row>(this.tableName);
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
    const row = await this.listings().where('owner_id', ownerId).first();
    return row ? this.toFields(row) : EMPTY_SEO;
  }

  /** Several pages at once, for a list that shows which ones are configured. */
  async forOwners(ownerIds: readonly string[]): Promise<ReadonlyMap<string, SeoFields>> {
    const out = new Map<string, SeoFields>();
    if (ownerIds.length === 0) return out;

    const rows = await this.listings().whereIn('owner_id', ownerIds).get();
    for (const row of rows) out.set(String(row.owner_id), this.toFields(row));
    return out;
  }

  /**
   * Upsert, because the toolkit's unique index says there is at most one row per
   * owner and a read-then-write would race two saves into a constraint error.
   */
  async put(ownerId: string, fields: SeoFields): Promise<void> {
    /**
     * The tail used to be `ON DUPLICATE KEY UPDATE … = VALUES(…)`, written out
     * here — a MySQL-only spelling in a file that otherwise asked the dialect
     * for everything. Postgres wants `ON CONFLICT (…) DO UPDATE SET … =
     * EXCLUDED.…`, so this statement was a syntax error there and could never
     * have run at all (B34-001, and the third of its family after B33-001 and
     * B33-004). The adapter spells it for whichever engine is running.
     *
     * The conflict target is named now, which MySQL never required: it upserts
     * against whichever unique index the row happens to hit. Saying `store_id,
     * owner_id` out loud is what lets a reader check that this is the index
     * meant — one listing per owner per store.
     */
    await this.listings().upsert(
      [
        {
          id: randomUUID(),
          owner_id: ownerId,
          title: fields.title,
          description: fields.description,
          canonical_url: fields.canonicalUrl,
          og_image_url: fields.ogImageUrl,
          no_index: fields.noIndex ? 1 : 0,
          no_follow: fields.noFollow ? 1 : 0,
        },
      ],
      { conflict: ['store_id', 'owner_id'] },
    );
  }
}
