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
import { Query, jsonHas, jsonWithout } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { HeldFieldValues } from '../application';

export class SqlHeldFieldValues implements HeldFieldValues {
  private readonly values: SqlFieldValueRepository;
  private readonly versions: Query | null;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    /** Where the values lie, e.g. `pages_metafields`. */
    table: string,
    /** Where its versions lie. A blog has none. */
    private readonly versionTable: string | null,
  ) {
    this.values = new SqlFieldValueRepository(executor, table, dialect);
    this.versions = versionTable ? new Query(executor, dialect, { storeScopedTables: [versionTable] }) : null;
  }

  held(): Promise<ReadonlyMap<string, number>> {
    return this.values.held();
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
