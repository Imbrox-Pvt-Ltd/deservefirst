/**
 * Auth · infrastructure/held-roles.ts
 * The roles people hold in one organisation, and what each may do.
 * Layer: infrastructure.
 */

import { as, col, compare, isNull, or, type Query } from '../../core/query';
import { presetOf, type HeldRole } from '../domain';

export const permissionsOf = (raw: unknown): readonly string[] => {
  const list = typeof raw === 'string' ? (JSON.parse(raw || '[]') as unknown) : raw;
  return Array.isArray(list) ? list.map(String) : [];
};

export const textOf = (value: unknown): string | null =>
  value === null || value === undefined || String(value).trim() === '' ? null : String(value);

export async function heldRoles(
  query: Query,
  organizationId: string,
  userId?: string,
): Promise<readonly (HeldRole & { userId: string })[]> {
  const held = query
    .table<Record<string, unknown>>('role_assignments', { scope: 'none', alias: 'ra' })
    .select(
      as(col('ra.user_id'), 'user_id'),
      as(col('ra.store_id'), 'store_id'),
      as(col('r.id'), 'role_id'),
      as(col('r.name'), 'name'),
      as(col('r.handle'), 'handle'),
      as(col('r.system'), 'system'),
      as(col('r.permissions'), 'permissions'),
    )
    .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
    .where('ra.organization_id', organizationId)
    .whereNull('r.deleted_at')
    // An operator's role lives in this table too, and is not this company's business.
    .whereCondition(or(isNull(col('r.category')), compare(col('r.category'), '<>', 'platform')))
    .orderBy('r.name', 'ASC');
  if (userId) held.where('ra.user_id', userId);
  return (await held.get()).map((row) => ({
    userId: String(row.user_id),
    roleId: String(row.role_id),
    name: String(row.name ?? ''),
    preset: presetOf(row.handle, String(row.name ?? '')),
    system: Boolean(row.system),
    storeId: textOf(row.store_id),
    permissions: permissionsOf(row.permissions),
  }));
}
