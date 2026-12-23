/**
 * Storefront · infrastructure/sql-storefront-access.ts
 * The one row that says whether a store is open.
 *
 * Scoped to a store named by the caller, like `sql-preferences.ts`: the public
 * storefront reads this too, on every request, having resolved its store from a
 * hostname. One lookup by primary key.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { now, Query } from '../../core/query';
import type { StorefrontAccess } from '../domain/storefront-access';

interface Row extends Record<string, unknown> {}

const TABLE = 'storefront_access';

export class SqlStorefrontAccess {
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

  async read(): Promise<StorefrontAccess | null> {
    const row = await this.table()
      .select('state', 'password_hash', 'visitor_message', 'version')
      .where('id', this.storeId)
      .first();
    if (!row) return null;
    const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
    return {
      // Anything but the one word that opens a store leaves it shut.
      state: row.state === 'open' ? 'open' : 'private',
      passwordHash: text(row.password_hash),
      message: text(row.visitor_message),
      version: Number(row.version),
    };
  }

  /** Writes only over the version before `next`; false when somebody else has. */
  async write(next: StorefrontAccess): Promise<boolean> {
    const values = {
      state: next.state,
      password_hash: next.passwordHash,
      visitor_message: next.message,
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
