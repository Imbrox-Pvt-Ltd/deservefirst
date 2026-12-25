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

import { presetOf } from '../domain';
import { and, as, col, compare, inList, isNull, or, type Query } from '../../core/query';

interface Row extends Record<string, unknown> {}

export interface StaffMember {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  /** `active`, `invited`, `suspended` — whatever the membership records. */
  readonly status: string;
  readonly roles: readonly string[];
  /** The same roles, with what a screen needs to say each in its own language. */
  readonly roleLabels: readonly { readonly name: string; readonly preset: string | null; readonly system: boolean }[];
  readonly joinedAt: string | null;
}

export class SqlStaffRepository {
  constructor(private readonly query: Query) {}

  /** Of these accounts, the addresses their holders have confirmed. */
  async confirmedAddresses(userIds: readonly string[]): Promise<readonly string[]> {
    if (userIds.length === 0) return [];
    const rows = await this.query
      .table<Row>('users', { scope: 'none' })
      .select('email')
      .whereCondition(inList(col('id'), [...userIds]))
      .where('status', 'active')
      .whereNotNull('email_verified_at')
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => String(row.email));
  }

  async forStore(storeId: string): Promise<readonly StaffMember[]> {
    /**
     * The role join is LEFT so a member with no assignment still appears —
     * which is exactly the person an administrator is looking for when they
     * ask why somebody cannot see anything.
     *
     * Two kinds of assignment belong on this list:
     *
     *   · one whose `store_id` is THIS store — "Store administrator" here; and
     *   · one whose `store_id` is NULL — an organisation role, which is how
     *     the seed owner holds "Organization owner" on every store they can
     *     open. Matching only `ra.store_id = storeId` dropped that role, so
     *     the Users screen named half of what the seat can do.
     *
     * The NULL arm is also tied to `m.organization_id`. Joined tables are not
     * given the adapter's tenant predicate, and an organisation role from
     * another org would otherwise ride in on the user id alone.
     *
     * `memberships` is organisation-scoped, not store-scoped. The adapter
     * injects `organization_id` and stops there. A previous comment claimed
     * the adapter injected `store_id` because it believed this table lived on
     * the store boundary; it does not, and without an explicit store predicate
     * `GET /auth/staff` listed every colleague in the organisation — including
     * people who can open a different store and not this one.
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
        as(col('r.handle'), 'role_handle'),
        as(col('r.system'), 'role_system'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      .leftJoin(
        'role_assignments',
        and(
          compare(col('ra.user_id'), '=', col('m.user_id')),
          or(
            compare(col('ra.store_id'), '=', storeId),
            and(
              isNull(col('ra.store_id')),
              compare(col('ra.organization_id'), '=', col('m.organization_id')),
            ),
          ),
        ),
        'ra',
      )
      .leftJoin('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .where('m.store_id', storeId)
      // Somebody waiting to answer is shown as invited; somebody who left is not here.
      .whereCondition(inList(col('m.status'), ['active', 'pending']))
      .whereNull('m.deleted_at')
      .orderBy('u.email', 'ASC')
      .get();

    const byUser = new Map<string, StaffMember & { roles: string[]; roleLabels: StaffMember['roleLabels'][number][] }>();
    for (const row of rows) {
      const userId = String(row.user_id);
      const existing = byUser.get(userId);
      const name = row.role_name === null || row.role_name === undefined ? null : String(row.role_name);
      const label = name === null ? null : { name, preset: presetOf(row.role_handle, name), system: Boolean(row.role_system) };

      if (existing) {
        // One row per role assignment; the same person arrives more than once.
        if (label && !existing.roles.includes(label.name)) {
          existing.roles.push(label.name);
          existing.roleLabels.push(label);
        }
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
        roles: label ? [label.name] : [],
        roleLabels: label ? [label] : [],
        joinedAt: row.joined_at ? new Date(String(row.joined_at)).toISOString() : null,
      });
    }

    return [...byUser.values()];
  }
}
