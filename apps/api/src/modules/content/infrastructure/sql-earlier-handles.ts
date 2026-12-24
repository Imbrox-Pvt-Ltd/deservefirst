/**
 * Content · infrastructure/sql-earlier-handles.ts
 * What a blog, post, page, menu or entry used to be called.
 *
 * A theme names these by handle, in files nobody can rewrite for every theme a
 * store has. So a rename leaves the old handle here, and a theme that still
 * says it finds the same record. This is not a redirect: a web address that
 * moved keeps working only when the merchant asks for that.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { QueryExecutor } from '../../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import type { EarlierHandle, EarlierHandlesPort } from '../application/earlier-handles';

export class SqlEarlierHandles implements EarlierHandlesPort {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect = postgresDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: ['earlier_handles'] });
  }

  remember(earlier: EarlierHandle): Promise<void> {
    return recordEarlierHandle(this.query, earlier);
  }
}

/** Through a transaction when the rename is written in one. */
export async function recordEarlierHandle(
  query: Query,
  { kind, scope = '', was, subjectId }: EarlierHandle,
): Promise<void> {
  // One record at a time answers to a name, and the last to give it up is it.
  await query
    .table('earlier_handles')
    .where('kind', kind)
    .where('scope', scope)
    .where('was', was)
    .delete();
  await query
    .table('earlier_handles')
    .insert([{ id: randomUUID(), kind, scope, was, subject_id: subjectId }]);
}
