/**
 * Content · infrastructure/sql-record-labels.ts
 * What this store's pages, posts and blogs are called, by id or by a word of
 * their title, for a field that points at one.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { RecordKind, RecordLabel } from '../application';

const TABLES: Readonly<Record<RecordKind, string>> = { page: 'pages', article: 'blog_posts', blog: 'blogs' };
/** How many a chooser shows, the last changed first. */
const SHOWN = 50;

export class SqlRecordLabels {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: Object.values(TABLES) });
  }

  private from(kind: RecordKind) {
    requireStoreContext('content.recordLabels');
    // A blog is never hidden, so it has no status to read.
    return this.query
      .table<Record<string, unknown>>(TABLES[kind])
      .select(...(kind === 'blog' ? ['id', 'title'] : ['id', 'title', 'status']))
      .whereNull('deleted_at');
  }

  async named(kind: RecordKind, ids: readonly string[]): Promise<readonly RecordLabel[]> {
    if (ids.length === 0) return [];
    return (await this.from(kind).whereIn('id', [...ids]).get()).map((row) => toLabel(kind, row));
  }

  async search(kind: RecordKind, term: string): Promise<readonly RecordLabel[]> {
    const rows = this.from(kind).orderBy('updated_at', 'DESC').orderBy('id', 'ASC').limit(SHOWN);
    if (term.trim() !== '') rows.whereContains('title', term.trim());
    return (await rows.get()).map((row) => toLabel(kind, row));
  }
}

const toLabel = (kind: RecordKind, row: Record<string, unknown>): RecordLabel => ({
  kind,
  id: String(row.id),
  name: String(row.title ?? ''),
  status: kind === 'blog' || row.status === 'published' ? 'published' : 'draft',
});
