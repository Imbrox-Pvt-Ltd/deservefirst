/**
 * Auth · infrastructure/staff.repository.ts
 * Who can get into this store, and as what.
 *
 * One query rather than a membership read followed by a role read per person:
 * a staff list is small but it is rendered on every visit to the Users screen,
 * and the N+1 version is the kind that looks fine on a seed store with one
 * member and is noticed on the store with forty.
 *
 * Roles are aggregated per person because a seat can hold more than one — the
 * seed owner holds "Organization owner" at the org and "Store administrator"
 * here — and showing only the first would misdescribe what somebody can do.
 * Layer: infrastructure.
 */

import { and, as, col, compare, type Query } from '../../core/query';

interface Row extends Record<string, unknown> {}

export interface StaffMember {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  /** `active`, `invited`, `suspended` — whatever the membership records. */
  readonly status: string;
  readonly roles: readonly string[];
  readonly joinedAt: string | null;
}

export class SqlStaffRepository {
  constructor(private readonly query: Query) {}

  async forStore(storeId: string): Promise<readonly StaffMember[]> {
    /**
     * The role join is LEFT and store-scoped ON ITS OWN CONDITION.
     *
     * Put `ra.store_id` in the WHERE instead and the join turns inner: a member
     * with no role assignment at this store vanishes from the list entirely —
     * which is exactly the person an administrator is looking for when they ask
     * why somebody cannot see anything.
     *
     * The membership's own store predicate is no longer written here at all.
     * `memberships` is a store-scoped table, so the adapter injects it from the
     * ambient context (§4.10) — which also means this read cannot be pointed at
     * another shop's staff by passing a different id.
     */
    const rows = await this.query
      .table<Row>('memberships', { alias: 'm' })
      .select(
        as(col('m.user_id'), 'user_id'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('m.status'), 'status'),
        as(col('m.created_at'), 'joined_at'),
        as(col('r.name'), 'role_name'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      .leftJoin(
        'role_assignments',
        and(
          compare(col('ra.user_id'), '=', col('m.user_id')),
          compare(col('ra.store_id'), '=', storeId),
        ),
        'ra',
      )
      .leftJoin('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .whereNull('m.deleted_at')
      .orderBy('u.email', 'ASC')
      .get();

    const byUser = new Map<string, StaffMember & { roles: string[] }>();
    for (const row of rows) {
      const userId = String(row.user_id);
      const existing = byUser.get(userId);
      const role = row.role_name === null || row.role_name === undefined ? null : String(row.role_name);

      if (existing) {
        // One row per role assignment; the same person arrives more than once.
        if (role && !existing.roles.includes(role)) existing.roles.push(role);
        continue;
      }

      byUser.set(userId, {
        userId,
        email: String(row.email ?? ''),
        // Assembled here rather than in the browser: a person with only a first
        // name should read as "Ada", not "Ada undefined".
        name: [row.first_name, row.last_name]
          .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
          .filter((part) => part !== '')
          .join(' ') || null,
        status: String(row.status ?? 'active'),
        roles: role ? [role] : [],
        joinedAt: row.joined_at ? new Date(String(row.joined_at)).toISOString() : null,
      });
    }

    return [...byUser.values()];
  }
}
