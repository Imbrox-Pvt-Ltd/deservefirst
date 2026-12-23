/**
 * Storefront · infrastructure/sql-preferences.ts
 * The one row of preferences a store has.
 *
 * Scoped to a store named by the caller rather than read from the request: the
 * public storefront reads this too, and it resolved its store from a hostname.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { now, Query } from '../../core/query';
import type { PreferencesRecord } from '../domain/preferences';

interface Row extends Record<string, unknown> {}

const TABLE = 'storefront_preferences';

export class SqlPreferences {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly storeId: string,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE] });
  }

  private table() {
    return this.query.forStore(this.storeId).table<Row>(TABLE);
  }

  async read(): Promise<PreferencesRecord | null> {
    const row = await this.table()
      .select('home_title', 'home_description', 'social_image_file_id', 'version')
      .where('id', this.storeId)
      .first();
    if (!row) return null;
    const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
    return {
      homeTitle: text(row.home_title),
      homeDescription: text(row.home_description),
      socialImageFileId: text(row.social_image_file_id),
      version: Number(row.version),
    };
  }

  /** Writes only over the version before `next`; false when somebody else has. */
  async write(next: PreferencesRecord): Promise<boolean> {
    const values = {
      home_title: next.homeTitle,
      home_description: next.homeDescription,
      social_image_file_id: next.socialImageFileId,
      version: next.version,
      updated_at: now(),
    };
    if (next.version > 1) {
      const changed = await this.table()
        .where('id', this.storeId)
        .where('version', next.version - 1)
        .update(values);
      return changed > 0;
    }
    try {
      await this.table().insert([{ id: this.storeId, created_at: now(), ...values }]);
      return true;
    } catch (error) {
      // Two first saves at once: the primary key let one of them in.
      if (await this.read()) return false;
      throw error;
    }
  }
}
