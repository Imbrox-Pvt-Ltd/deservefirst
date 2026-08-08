/**
 * Auth · infrastructure/system-role-sync.ts
 * Brings platform-managed roles up to date with what is installed.
 *
 * Runs at boot, after the registry is sealed, because that is the first moment
 * the platform knows every permission every module declares. It writes only
 * when a role is actually missing something, so a steady-state boot does no
 * writes at all and a noisy one names exactly what it granted.
 *
 * The alternative — a migration — was rejected for one reason: a migration runs
 * once, and modules are installed and enabled continuously. A store that gains
 * a module next month would be back in the same hole the day after the
 * migration ran.
 * Layer: infrastructure.
 */

import { Binder, writerFor } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { reconcileSystemRoles, type DeclaredPermission, type RoleSnapshot } from '../domain';

interface Row extends Record<string, unknown> {}

function parseList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry));
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
  } catch {
    return [];
  }
}

export interface SystemRoleSyncResult {
  readonly rolesUpdated: number;
  readonly permissionsGranted: readonly string[];
}

export async function syncSystemRoles(
  executor: QueryExecutor,
  declared: readonly DeclaredPermission[],
  dialect: SqlDialect = postgresDialect,
): Promise<SystemRoleSyncResult> {
  const q = (name: string) => dialect.quoteIdentifier(name);

  const read = new Binder(dialect);
  const sql = `SELECT ${q('id')}, ${q('name')}, ${q('category')}, ${q('system')}, ${q('permissions')}
      FROM ${q('roles')}
      WHERE ${q('system')} = ${read.add(1)} AND ${q('deleted_at')} IS NULL`;
  const statement = read.finish(sql);
  const rows = await executor.query<Row>(statement.sql, statement.parameters);

  const snapshots: RoleSnapshot[] = rows.map((row) => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    category: row.category === null || row.category === undefined ? null : String(row.category),
    system: row.system === 1 || row.system === true,
    permissions: parseList(row.permissions),
  }));

  const changes = reconcileSystemRoles(snapshots, declared);
  if (changes.length === 0) return { rolesUpdated: 0, permissionsGranted: [] };

  const writer = writerFor(executor, 'granting newly declared permissions to system roles');
  const granted = new Set<string>();

  for (const change of changes) {
    const bind = new Binder(dialect);
    const update = `UPDATE ${q('roles')}
        SET ${q('permissions')} = ${bind.add(JSON.stringify(change.permissions))},
            ${q('updated_at')} = ${bind.add(new Date())}
        WHERE ${q('id')} = ${bind.add(change.roleId)}`;
    const written = bind.finish(update);
    await writer.execute(written.sql, written.parameters);
    for (const key of change.added) granted.add(key);
  }

  return { rolesUpdated: changes.length, permissionsGranted: [...granted].sort() };
}
