/**
 * Content · infrastructure/sql-entry-revisions.repository.ts
 * The saved versions of content type entries.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { parseJsonColumn } from '../../../core/database';
import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { EntryHistory, EntryRevision } from '../application';

type Row = Record<string, unknown>;

export class SqlEntryRevisions implements EntryHistory {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['metaobject_entry_revisions'] });
  }

  private revisions() {
    requireStoreContext('content.entries.revisions');
    return this.query.table<Row>('metaobject_entry_revisions');
  }

  private toRevision(row: Row): EntryRevision {
    const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
    const values = parseJsonColumn(row.values);
    const from = row.restored_from_version;
    return {
      id: String(row.id),
      entryId: String(row.entry_id),
      entryVersion: Number(row.entry_version),
      displayName: text(row.display_name),
      values: (values && typeof values === 'object' && !Array.isArray(values) ? values : {}) as EntryRevision['values'],
      authorName: text(row.author_name),
      reason: row.reason === 'restored' ? 'restored' : 'saved',
      restoredFromVersion: from === null || from === undefined ? null : Number(from),
      createdAt: new Date(row.created_at as string).toISOString(),
    };
  }

  async record(revision: Omit<EntryRevision, 'id' | 'createdAt'>): Promise<void> {
    await this.revisions().insert([
      {
        id: randomUUID(),
        entry_id: revision.entryId,
        entry_version: revision.entryVersion,
        display_name: revision.displayName,
        values: JSON.stringify(revision.values),
        author_name: revision.authorName,
        reason: revision.reason,
        restored_from_version: revision.restoredFromVersion,
      },
    ]);
  }

  async list(entryId: string, limit = 25): Promise<readonly EntryRevision[]> {
    const rows = await this.revisions()
      .where('entry_id', entryId)
      .whereNull('deleted_at')
      .orderBy('entry_version', 'DESC')
      .limit(limit)
      .get();
    return rows.map((row) => this.toRevision(row));
  }

  /** By entry as well as id, so one entry's editor cannot restore another's words. */
  async find(entryId: string, revisionId: string): Promise<EntryRevision | null> {
    const row = await this.revisions()
      .where('entry_id', entryId)
      .where('id', revisionId)
      .whereNull('deleted_at')
      .first();
    return row ? this.toRevision(row) : null;
  }
}
