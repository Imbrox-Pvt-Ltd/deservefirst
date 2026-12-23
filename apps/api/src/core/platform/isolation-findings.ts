/**
 * Core · platform/isolation-findings.ts
 * Keeps what the query guard found where `platform doctor` can read it.
 *
 * One row for each place in the code, renewed each time the API starts and
 * meets it again, so what has been repaired grows old and stops being told.
 * Layer: core (infrastructure).
 */

import { createHash } from 'node:crypto';

import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import { now, Query } from '../query';
import type { IsolationFinding } from '../tenant-context';

export const ISOLATION_FINDINGS = 'isolation.';

/** `executor` is the plain one: this may not be part of the caller's transaction. */
export function isolationFindings(executor: QueryExecutor, dialect: SqlDialect): (finding: IsolationFinding) => Promise<void> {
  const query = new Query(executor, dialect, { storeScopedTables: [] });
  return async (finding) => {
    const id = createHash('sha256').update(JSON.stringify(finding)).digest('hex').slice(0, 32);
    const handle = `${ISOLATION_FINDINGS}${id}`;
    await query.table('platform_settings', { scope: 'none' }).upsert(
      [{ id, handle, setting_key: handle, value: JSON.stringify({ v: { ...finding, at: new Date().toISOString() } }), updated_at: now(), version: 1 }],
      { conflict: ['handle'], update: ['value', 'updated_at'] },
    );
  };
}
