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

import { Binder } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';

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
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  async forStore(storeId: string): Promise<readonly StaffMember[]> {
    const bind = new Binder(this.dialect);

    /**
     * The role join is LEFT and store-scoped on its own condition.
     *
     * Put `ra.store_id = ?` in the WHERE instead and the join turns inner: a
     * member with no role assignment at this store vanishes from the list
     * entirely — which is exactly the person an administrator is looking for
     * when they ask why somebody cannot see anything.
     */
    const sql = `SELECT m.${this.q('user_id')} AS ${this.q('user_id')},
            u.${this.q('email')} AS ${this.q('email')},
            u.${this.q('first_name')} AS ${this.q('first_name')},
            u.${this.q('last_name')} AS ${this.q('last_name')},
            m.${this.q('status')} AS ${this.q('status')},
            m.${this.q('created_at')} AS ${this.q('joined_at')},
            r.${this.q('name')} AS ${this.q('role_name')}
        FROM ${this.q('memberships')} m
        JOIN ${this.q('users')} u ON u.${this.q('id')} = m.${this.q('user_id')}
        LEFT JOIN ${this.q('role_assignments')} ra
          ON ra.${this.q('user_id')} = m.${this.q('user_id')}
         AND ra.${this.q('store_id')} = ${bind.add(storeId)}
        LEFT JOIN ${this.q('roles')} r ON r.${this.q('id')} = ra.${this.q('role_id')}
        WHERE m.${this.q('store_id')} = ${bind.add(storeId)}
          AND m.${this.q('deleted_at')} IS NULL
        ORDER BY u.${this.q('email')} ASC`;

    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);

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
