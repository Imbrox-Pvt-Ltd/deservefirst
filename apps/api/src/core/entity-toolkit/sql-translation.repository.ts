/**
 * Core · entity-toolkit/sql-translation.repository.ts
 * One entity's `*_translations` satellite, for any entity.
 *
 * **B53-005.** This was `ProductTranslationRepository` in the catalog module,
 * written for `products_translations` in Batch 52. Collections, pages and blog
 * posts need the identical four methods against their own tables, and a module
 * may not reach into another module's infrastructure (§14.1) — so it moves
 * here, table-parameterised, exactly as `SqlSeoRepository` already is.
 *
 * No behaviour changed in the move. The comments that explain WHY each rule is
 * what it is came with it, because they are the parts that are expensive to
 * rediscover.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import { Query } from '../query';
import type { QueryExecutor } from '../list-engine';
import { postgresDialect, type SqlDialect } from '../list-engine/dialect';
import { requireStoreContext } from '../tenant-context';
import type { StoredTranslation, TranslationPort, TranslationSeen } from './translation-panel';

/** Somebody else's row holds the place this one was for. */
const isTaken = (error: unknown): boolean =>
  ['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code));

interface Row extends Record<string, unknown> {}

export class SqlTranslationRepository implements TranslationPort {
  constructor(
    private readonly executor: QueryExecutor,
    /** The owning entity's satellite table, e.g. `collections_translations`. */
    private readonly tableName: string,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The satellite is store-scoped, so the tenant reaches the WHERE of every
     * read and the VALUES of every insert. The table NAME is a constructor
     * argument — one instance per owning entity — so the scoped list is built
     * from it rather than written out and forgotten (**B31-002**).
     */
    private readonly query: Query = new Query(executor, dialect, {
      storeScopedTables: [tableName],
    }),
  ) {}

  /**
   * What this record has in one language, keyed by field.
   *
   * One locale at a time, because that is how the panel is used — a merchant
   * works in French, saves, then switches to German — and reading every
   * language of every field to render one of them is a query that grows with
   * the merchant's ambition.
   */
  async forOwner(ownerId: string, locale: string): Promise<Record<string, StoredTranslation>> {
    requireStoreContext(`${this.tableName}.read`);

    const rows = await this.query
      .table<Row>(this.tableName)
      .select('id', 'field', 'value', 'outdated')
      .where('owner_id', ownerId)
      .where('locale', locale)
      .get();

    return Object.fromEntries(
      rows.map((row) => [
        String(row.field),
        {
          value: String(row.value ?? ''),
          // MySQL hands back 1/0 for a TINYINT and Postgres a boolean. Both are
          // truthy-correct; `=== true` would read every MySQL row as current,
          // and the "needs review" badge would never appear on the dialect this
          // install actually runs.
          outdated: Boolean(row.outdated),
          version: String(row.id),
        } satisfies StoredTranslation,
      ]),
    );
  }

  /**
   * Stores one field's translation.
   *
   * Replace rather than append: the table's unique key is
   * (store, owner, field, locale), so a corrected translation must not race
   * its own insert against the old row.
   *
   * `status: 'published'` because these panels have no draft state, and
   * `resolveTranslation` only ever returns published records — writing anything
   * else would store a translation the storefront can never serve. A draft
   * workflow is a feature, not a default.
   *
   * Saving clears `outdated`: the merchant has just looked at the source and
   * the translation together, which is what reviewing means.
   *
   * With `seen`, the statement itself asks whether that is still what is there.
   * By the row's id, which every save renews: the words would not do, because
   * the database calls "Ete" and "Été" the same.
   */
  async save(ownerId: string, locale: string, field: string, value: string, seen?: TranslationSeen): Promise<boolean> {
    const storeId = requireStoreContext(`${this.tableName}.write`).storeId as StoreId;

    const written = { id: randomUUID(), value, status: 'published', outdated: false };
    if (typeof seen === 'string') {
      const rows = this.query.table(this.tableName).where('owner_id', ownerId).where('id', seen);
      return (await rows.update(written)) > 0;
    }

    if (seen === undefined) await this.clear(ownerId, locale, field);
    try {
      await this.query
        .table(this.tableName)
        .insert([{ ...written, store_id: storeId, owner_id: ownerId, field, locale }]);
      return true;
    } catch (error) {
      if (seen === null && isTaken(error)) return false;
      throw error;
    }
  }

  /** The database undoes it all when `work` fails, and may run it again. */
  async together<T>(work: (port: TranslationPort) => Promise<T>): Promise<T> {
    return this.query.transaction((tx) =>
      work(new SqlTranslationRepository(this.executor, this.tableName, this.dialect, tx)),
    );
  }

  /**
   * Removes a translation.
   *
   * Absent, not empty — `resolveTranslation` falls back to the source value
   * when a field has no record, so a stored `''` would serve a blank title to
   * every customer reading in that language.
   */
  async clear(ownerId: string, locale: string, field: string, seen?: TranslationSeen): Promise<boolean> {
    if (seen === null) return true;
    const rows = this.query
      .table(this.tableName)
      .where('owner_id', ownerId)
      .where('locale', locale)
      .where('field', field);
    if (seen === undefined) {
      await rows.delete();
      return true;
    }
    return (await rows.where('id', seen).delete()) > 0;
  }

  /**
   * Flags every language's copy of the fields that just changed.
   *
   * Every locale at once, deliberately: a title edit invalidates the French and
   * the German equally, and asking per locale would mean knowing which
   * languages this record has been translated into before knowing whether it
   * matters.
   */
  async markOutdated(ownerId: string, fields: readonly string[]): Promise<void> {
    if (fields.length === 0) return;

    await this.query
      .table(this.tableName)
      .where('owner_id', ownerId)
      .whereIn('field', [...fields])
      .update({ outdated: true });
  }
}
