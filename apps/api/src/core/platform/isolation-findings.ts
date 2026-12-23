/**
 * Core · platform/isolation-findings.ts
 * Keeps what the query guard found where `platform doctor` can read it.
 *
 * One row for each place in the code, renewed each time the API starts and
 * meets it again, so what has been repaired grows old and stops being told.
 * Layer: core (infrastructure).
 */

import { createHash } from 'node:crypto';

import { MysqlExecutor } from '../database/mysql-executor';
import type { SqlDialect } from '../list-engine/dialect';
import { now, Query } from '../query';
import type { IsolationFinding } from '../tenant-context';

export const ISOLATION_FINDINGS = 'isolation.';

/** Takes the pool, so that a finding is kept when the caller's own transaction is not. */
export function isolationFindings(pool: ConstructorParameters<typeof MysqlExecutor>[0]['pool'], dialect: SqlDialect): (finding: IsolationFinding) => Promise<void> {
  const query = new Query(new MysqlExecutor({ pool }), dialect, { storeScopedTables: [] });
  return async (finding) => {
    const id = createHash('sha256').update(JSON.stringify(finding)).digest('hex').slice(0, 32);
    const handle = `${ISOLATION_FINDINGS}${id}`;
    await query.table('platform_settings', { scope: 'none' }).upsert(
      [{ id, handle, setting_key: handle, value: JSON.stringify({ v: { ...finding, at: new Date().toISOString() } }), updated_at: now(), version: 1 }],
      { conflict: ['handle'], update: ['value', 'updated_at'] },
    );
  };
}
