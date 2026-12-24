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
 *
 * Scope: platform. Deliberately so, and it is the point rather than an
 * omission: a permission a module has just declared has to reach the system
 * roles of EVERY organisation, not the one whose request happened to boot the
 * process — and there is no request here at all. `roles` is organisation-scoped
 * everywhere else, so the crossing is written out with `scope: 'none'` at the
 * one place it happens rather than left implicit (B31-002).
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import { Query } from '../../core/query';
import { isStoreGrantable, type PermissionDeclaration } from '@deservefirst/contracts';

import {
  presetHandle,
  reconcileSystemRoles,
  STORE_ADMINISTRATOR,
  type DeclaredPermission,
  type RoleSnapshot,
} from '../domain';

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
  /**
   * Nothing declared scoped: this runs at BOOT, before any request, so there is
   * no ambient tenant to inject and `roles` is organisation-scoped anyway. The
   * reconciliation is deliberately platform-wide — a permission a module just
   * declared has to reach every organisation's system roles, not one.
   */
  const query = new Query(executor, dialect, { storeScopedTables: [] });
  const table = () => query.table<Row>('roles', { scope: 'none' });

  const rows = await table()
    .select('id', 'name', 'category', 'system', 'permissions')
    .where('system', 1)
    .whereNull('deleted_at')
    .get();

  const snapshotOf = (row: Row): RoleSnapshot => ({
    id: String(row.id),
    name: String(row.name ?? ''),
    category: row.category === null || row.category === undefined ? null : String(row.category),
    system: row.system === 1 || row.system === true,
    permissions: parseList(row.permissions),
  });

  /**
   * The ready-made administrator of one store promises everything a store has,
   * so it follows the modules too, for as long as nobody has edited it: an
   * edited role is the organisation's own, and its first version is the only
   * one that is not.
   */
  const administrators = await table()
    .select('id', 'name', 'category', 'system', 'permissions')
    .where('handle', presetHandle(STORE_ADMINISTRATOR))
    .where('version', 1)
    .whereNull('deleted_at')
    .get();

  const changes = [
    ...reconcileSystemRoles(rows.map(snapshotOf), declared),
    ...reconcileSystemRoles(
      administrators.map((row) => ({ ...snapshotOf(row), category: 'store', system: true })),
      declared
        .filter((entry) => isStoreGrantable(entry as PermissionDeclaration))
        .map(({ key }) => ({ key, categories: ['store'] })),
    ),
  ];
  if (changes.length === 0) return { rolesUpdated: 0, permissionsGranted: [] };

  const untouched = new Set(administrators.map((row) => String(row.id)));
  const granted = new Set<string>();

  for (const change of changes) {
    const role = table().where('id', change.roleId);
    // Still nobody's: an edit made since it was read is the organisation's own.
    if (untouched.has(change.roleId)) role.where('version', 1);
    await role.update({
      permissions: JSON.stringify(change.permissions),
      updated_at: new Date(),
    });
    for (const key of change.added) granted.add(key);
  }

  return { rolesUpdated: changes.length, permissionsGranted: [...granted].sort() };
}
