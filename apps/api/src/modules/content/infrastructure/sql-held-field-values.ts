/**
 * Content · infrastructure/sql-held-field-values.ts
 * What records of one kind still hold in a deleted field, and its erasing.
 *
 * A saved version keeps fields by their definition's id, so erasing one takes
 * that key out of every version too: "erase" would otherwise be undone by a
 * restore.
 * Layer: infrastructure.
 */

import { SqlFieldValueRepository } from '../../../core/entity-toolkit';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query, and, col, compare, isNull, jsonHas, jsonWithout, not, type Condition } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { HeldField, HeldFieldValues } from '../application';

/** Which records readers have, and which they will without anybody deciding again. A blog and the shop have no draft. */
const SHOWN: Readonly<Record<string, { readonly live?: (at: Date) => Condition; readonly scheduled?: (at: Date) => Condition }>> = {
  pages_metafields: {
    live: () => compare(col('o.status'), '=', 'published'),
    scheduled: () => and(compare(col('o.status'), '<>', 'published'), not(isNull(col('o.scheduled_at')))),
  },
  blog_posts_metafields: {
    live: (at) => and(compare(col('o.status'), '=', 'published'), compare(col('o.published_at'), '<=', at)),
    scheduled: (at) => and(compare(col('o.status'), '=', 'published'), compare(col('o.published_at'), '>', at)),
  },
  blogs_metafields: {},
  stores_metafields: {},
};

export class SqlHeldFieldValues implements HeldFieldValues {
  private readonly values: SqlFieldValueRepository;
  private readonly versions: Query | null;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    /** Where the values lie, e.g. `pages_metafields`. */
    private readonly table: string,
    /** Where its versions lie. A blog and the shop have none. */
    private readonly versionTable: string | null,
  ) {
    this.values = new SqlFieldValueRepository(executor, table, dialect);
    this.versions = versionTable ? new Query(executor, dialect, { storeScopedTables: [versionTable] }) : null;
  }

  async held(at = new Date()): Promise<ReadonlyMap<string, HeldField>> {
    const { live: isLive, scheduled: isScheduled } = SHOWN[this.table]!;
    const all = await this.values.held();
    if (all.size === 0) return new Map();
    const [live, scheduled] = await Promise.all([
      isLive ? this.values.held(isLive(at)) : all,
      isScheduled ? this.values.held(isScheduled(at)) : new Map<string, number>(),
    ]);
    return new Map(
      [...all].map(([id, records]) => {
        const [now, later] = [live.get(id) ?? 0, scheduled.get(id) ?? 0];
        return [id, { records, published: now + later, reach: now > 0 ? 'live' : later > 0 ? 'scheduled' : 'draft' }];
      }),
    );
  }

  async erase(definitionId: string): Promise<void> {
    requireStoreContext('content.eraseFieldValues');
    await this.values.erase(definitionId);
    await this.versions
      ?.table(this.versionTable!)
      .whereCondition(jsonHas('custom_fields', definitionId))
      .update({ custom_fields: jsonWithout('custom_fields', definitionId) });
  }
}
