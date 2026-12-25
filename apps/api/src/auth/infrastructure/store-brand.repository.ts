/**
 * Auth · infrastructure/store-brand.repository.ts
 * The brand on the store's own row.
 *
 * `stores` is not store-scoped, the row IS the store, so the id is the guard
 * here as it is for the profile: it comes from the request's scope alone.
 * Layer: infrastructure.
 */

import { readStoreBrand, type StoreBrand } from '@deservefirst/contracts';

import { add, col, now, type Query } from '../../core/query';

export class SqlStoreBrandRepository {
  constructor(private readonly query: Query) {}

  private row(storeId: string) {
    return this.query.table<{ brand: unknown }>('stores', { scope: 'none' }).where('id', storeId).whereNull('deleted_at');
  }

  /** Null when the store is gone. */
  async get(storeId: string): Promise<StoreBrand | null> {
    const row = await this.row(storeId).select('brand').first();
    return row ? readStoreBrand(row.brand) : null;
  }

  /**
   * Changes it with the row held, so that two saves at once follow one another.
   * `saved` runs in the same transaction: a change without its record is none.
   */
  async change(
    storeId: string,
    apply: (brand: StoreBrand) => StoreBrand,
    saved: (before: StoreBrand, after: StoreBrand) => Promise<void>,
  ): Promise<StoreBrand | null> {
    return this.query.together(async () => {
      const row = await this.row(storeId).select('brand').forUpdate().first();
      if (!row) return null;
      const before = readStoreBrand(row.brand);
      const after = apply(before);
      if (JSON.stringify(before) === JSON.stringify(after)) return before;
      await this.row(storeId).update({
        brand: JSON.stringify(after),
        updated_at: now(),
        version: add(col('version'), 1),
      });
      await saved(before, after);
      return after;
    });
  }
}
