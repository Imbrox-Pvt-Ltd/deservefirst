/**
 * Catalog · infrastructure/product-translation.repository.ts
 * A product's fields in another language.
 *
 * **B51-004.** `products_translations` has existed since `Product` declared
 * `translatableFields` — the schema builder provisions it, the toolkit lists it
 * as a satellite, and core carries the resolution and the outdated rules — and
 * nothing on this platform has ever written a row. The product screen's
 * Translations panel showed two hardcoded locales, an entry whose source text
 * was the literal string "Source description", an invented "Needs review" badge
 * and `onChange: () => {}`.
 *
 * That made it a different animal from the SEO panel (B41-005), the metafields
 * panel (B49-003) and the timeline (B51-001), which were disconnected surfaces
 * over tables full of real rows. This one had an empty table behind it: a
 * missing feature wearing a panel.
 *
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import { Query } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';

const TABLE = 'products_translations';

/** One field in one language, as the panel needs it. */
export interface StoredTranslation {
  readonly value: string;
  /** The source changed after this was written — core's `markOutdated` rule. */
  readonly outdated: boolean;
}

export class ProductTranslationRepository {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE] });
  }

  /**
   * What this product has in one language, keyed by field.
   *
   * One locale at a time because that is how the panel is used — a merchant
   * works in French, saves, then switches to German — and reading every
   * language of every field to render one of them is a query that grows with
   * the merchant's ambition.
   */
  async forProduct(productId: string, locale: string): Promise<Record<string, StoredTranslation>> {
    requireStoreContext('catalog.products.translations');

    const rows = await this.query
      .table<{ field: string; value: string | null; outdated: unknown }>(TABLE)
      .select('field', 'value', 'outdated')
      .where('owner_id', productId)
      .where('locale', locale)
      .get();

    return Object.fromEntries(
      rows.map((row) => [
        String(row.field),
        {
          value: String(row.value ?? ''),
          // MySQL hands back 1/0 for a TINYINT and Postgres a boolean. Both are
          // truthy-correct; `=== true` would read every MySQL row as current.
          outdated: Boolean(row.outdated),
        } satisfies StoredTranslation,
      ]),
    );
  }

  /**
   * Stores one field's translation.
   *
   * Replace rather than append, like the metafield writer: the table's unique
   * key is (store, owner, field, locale), so a second save of a corrected
   * translation must not race its own insert against the old row.
   *
   * `status: 'published'` because this panel has no draft state. Core's
   * `resolveTranslation` only ever returns published records, so writing
   * anything else here would store a translation the storefront can never
   * serve — a draft workflow is a feature, not a default.
   *
   * Saving clears `outdated`: the merchant has just looked at the source and
   * the translation together, which is exactly what reviewing means.
   */
  async save(productId: string, locale: string, field: string, value: string): Promise<void> {
    const storeId = requireStoreContext('catalog.products.translations').storeId as StoreId;

    await this.clear(productId, locale, field);

    await this.query.table(TABLE).insert([
      {
        id: randomUUID(),
        store_id: storeId,
        owner_id: productId,
        field,
        locale,
        value,
        status: 'published',
        outdated: false,
      },
    ]);
  }

  /**
   * Removes a translation.
   *
   * Absent, not empty. `resolveTranslation` falls back to the source value when
   * a field has no record, so a stored `''` would serve a blank product title
   * to every customer reading in that language — the same distinction the
   * metafield writer's `clear` turns on (**B50-002**).
   */
  async clear(productId: string, locale: string, field: string): Promise<void> {
    await this.query
      .table(TABLE)
      .where('owner_id', productId)
      .where('locale', locale)
      .where('field', field)
      .delete();
  }

  /**
   * Flags every language's copy of the fields that just changed.
   *
   * This is what makes the panel's "Needs review" badge mean something. Core
   * has carried the rule since the toolkit was written — "a translation is
   * outdated when its source changes" — as a pure function over records nobody
   * loaded. The product's own write path is the only place that knows a title
   * moved, so this is called from there.
   *
   * Every locale at once, deliberately: a title edit invalidates the French and
   * the German equally, and asking per locale would mean knowing which
   * languages this product has been translated into before knowing whether it
   * matters.
   */
  async markOutdated(productId: string, fields: readonly string[]): Promise<void> {
    if (fields.length === 0) return;

    await this.query
      .table(TABLE)
      .where('owner_id', productId)
      .whereIn('field', [...fields])
      .update({ outdated: true });
  }
}
