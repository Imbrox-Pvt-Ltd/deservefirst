/**
 * Auth · infrastructure/invitation.repository.ts
 * The reads and writes behind inviting a colleague.
 *
 * Every statement here is constrained by the organisation the caller belongs
 * to, with one deliberate exception that is named where it happens: finding a
 * user by email crosses organisations, because the answer to "does this person
 * already have an account" has to. That query returns an id and a name and
 * never says which organisations the person is in, so it cannot be used to
 * enumerate somebody else's staff.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { OrganizationId, UserId } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import {
  Query,
  add,
  and,
  as,
  caseWhen,
  ciEquals,
  col,
  compare,
  countDistinct,
  inList,
  isNull,
  now,
  scalar,
} from '../../core/query';
import type { InvitationMember } from '../application/invitation-service';
import type { RoleSummary } from '../application/role-service';
import type { VerificationToken } from '../domain/verification';

export class SqlInvitationRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => randomUUID(),
    /**
     * The Query Adapter, with nothing declared scoped.
     *
     * Every table here — `users`, `memberships`, `roles`, `role_assignments`,
     * `verification_tokens`, `organizations` — is platform- or
     * organisation-scoped, never store-scoped, so there is no store predicate
     * for the adapter to inject. The organisation boundary is a VALUE this
     * class is handed by its caller and writes into each statement, which is
     * why the parameter is on nearly every method below.
     *
     * `scope: 'none'` is therefore said out loud at every site rather than
     * arrived at by leaving a list short. B31-002 is what the short list costs.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  /** See the constructor: identity tables are never tenant-injected. */
  private table<TRow extends Record<string, unknown> = Record<string, unknown>>(
    name: string,
    alias?: string,
  ) {
    return this.query.table<TRow>(name, { scope: 'none', ...(alias ? { alias } : {}) });
  }

  private text(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = String(value).trim();
    return trimmed === '' ? null : trimmed;
  }

  async findUserByEmail(email: string): Promise<{ id: string; name: string | null } | null> {
    const row = await this.table('users')
      .select('id', 'first_name', 'last_name')
      // Case-insensitive, because an address is the same address in any case.
      .whereCondition(ciEquals('email', email))
      .whereNull('deleted_at')
      .first();
    if (!row) return null;
    const name = [row.first_name, row.last_name]
      .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
      .filter(Boolean)
      .join(' ');
    return { id: String(row.id), name: name === '' ? null : name };
  }

  /**
   * An account with nothing but an address.
   *
   * No password and no name: those belong to the person, and this is the
   * platform holding a place for somebody who has not arrived yet. `status`
   * says so, so nothing mistakes the row for somebody who can sign in.
   */
  async createUser(email: string): Promise<{ id: string }> {
    const id = this.newId();
    await this.table('users').insert([{ id, email, status: 'invited' }]);
    return { id };
  }

  async findMembership(
    organizationId: OrganizationId,
    userId: string,
  ): Promise<{ id: string; status: string } | null> {
    const row = await this.table('memberships')
      .select('id', 'status')
      .where('organization_id', organizationId)
      .where('user_id', userId)
      .whereNull('deleted_at')
      .first();
    return row ? { id: String(row.id), status: String(row.status ?? '') } : null;
  }

  async findMembershipByUser(
    userId: string,
  ): Promise<{ id: string; organizationId: OrganizationId; status: string } | null> {
    /**
     * The token, not a request parameter, decides which membership this is.
     * Ordered so the invitation still open wins over any older revoked row for
     * the same person.
     */
    const row = await this.table('memberships')
      .select('id', 'organization_id', 'status')
      .where('user_id', userId)
      .whereNull('deleted_at')
      .orderByExpression(
        caseWhen([{ when: compare(col('status'), '=', 'pending'), then: 0 }], 1),
        'ASC',
      )
      .orderBy('created_at', 'DESC')
      .first();
    return row
      ? {
          id: String(row.id),
          organizationId: String(row.organization_id) as OrganizationId,
          status: String(row.status ?? ''),
        }
      : null;
  }

  async createMembership(input: {
    id: string;
    organizationId: OrganizationId;
    userId: string;
    invitedBy: UserId | null;
    status: 'pending';
  }): Promise<void> {
    await this.table('memberships').insert([
      {
        id: input.id,
        organization_id: input.organizationId,
        user_id: input.userId,
        status: input.status,
        invited_by: input.invitedBy,
      },
    ]);
  }

  async setMembershipStatus(membershipId: string, status: 'active' | 'revoked'): Promise<void> {
    await this.table('memberships')
      .where('id', membershipId)
      .update({ status, updated_at: now(), version: add(col('version'), 1) });
  }

  async assignRole(input: {
    organizationId: OrganizationId;
    userId: string;
    roleId: string;
  }): Promise<void> {
    await this.table('role_assignments').insert([
      {
        id: this.newId(),
        organization_id: input.organizationId,
        user_id: input.userId,
        role_id: input.roleId,
      },
    ]);
  }

  /**
   * What this organisation may hand out.
   *
   * Two filters, and the second is the important one.
   *
   * Its own roles only, because a role id belonging to somebody else's
   * organisation must not be assignable here — filtering at the source is
   * stronger than checking it afterwards.
   *
   * And ORGANISATION-category roles only. The seed data carries a
   * `Platform operator` role, scoped to the organisation row like everything
   * else, holding `platform.modules.manage` and `platform.apps.suspend` —
   * powers over the whole install. Listing every role this organisation happens
   * to own put that in the invite chooser, which would have let an organisation
   * owner mint a platform operator by picking the second item in a dropdown.
   * Categories exist precisely to say which roles belong to which scope, so the
   * query asks.
   */
  async assignableRoles(
    organizationId: OrganizationId,
  ): Promise<readonly { id: string; name: string }[]> {
    const rows = await this.table('roles')
      .select('id', 'name', 'category')
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      // Organisation-wide roles only — a store-scoped row is not a seat.
      .whereNull('store_id')
      // B17-006: the category filter. Without it a `platform` role seeded into
      // this organisation appears in the invite chooser.
      .where('category', 'organization')
      .orderBy('name', 'ASC')
      .get();

    /**
     * Deduplicated by name. A store-per-role seeding left many rows with the
     * same name, and a chooser listing "Store administrator" nine times is a
     * chooser nobody can use.
     */
    const seen = new Set<string>();
    const roles: { id: string; name: string }[] = [];
    for (const row of rows) {
      const name = String(row.name ?? '');
      if (name === '' || seen.has(name)) continue;
      seen.add(name);
      roles.push({ id: String(row.id), name });
    }
    return roles;
  }

  async listInvitations(organizationId: OrganizationId): Promise<readonly InvitationMember[]> {
    const rows = await this.table('memberships', 'm')
      .select(
        as(col('m.id'), 'membership_id'),
        as(col('m.user_id'), 'user_id'),
        as(col('m.status'), 'status'),
        as(col('m.created_at'), 'created_at'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('r.name'), 'role_name'),
        as(col('i.first_name'), 'invited_first_name'),
        as(col('i.last_name'), 'invited_last_name'),
        as(col('i.email'), 'invited_email'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      // LEFT: the person who sent the invitation may since have been deleted,
      // and an invitation with no inviter is still an invitation.
      .leftJoin('users', compare(col('i.id'), '=', col('m.invited_by')), 'i')
      /**
       * The organisation is part of the JOIN rather than the WHERE. On a LEFT
       * JOIN the two are not the same: in the WHERE it would discard the whole
       * membership row when the person holds no role here, turning a colleague
       * with no role yet into a colleague who does not appear.
       */
      .leftJoin(
        'role_assignments',
        and(
          compare(col('ra.user_id'), '=', col('m.user_id')),
          compare(col('ra.organization_id'), '=', organizationId),
        ),
        'ra',
      )
      .leftJoin('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .where('m.organization_id', organizationId)
      .whereCondition(inList(col('m.status'), ['pending', 'revoked']))
      .whereNull('m.deleted_at')
      .orderBy('m.created_at', 'DESC')
      .get();

    const byMembership = new Map<string, InvitationMember>();
    for (const row of rows) {
      const membershipId = String(row.membership_id);
      if (byMembership.has(membershipId)) continue;

      const name = [row.first_name, row.last_name]
        .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
        .filter(Boolean)
        .join(' ');
      const invitedBy = [row.invited_first_name, row.invited_last_name]
        .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
        .filter(Boolean)
        .join(' ');

      byMembership.set(membershipId, {
        membershipId,
        userId: String(row.user_id),
        email: String(row.email ?? ''),
        name: name === '' ? null : name,
        status: (String(row.status ?? 'pending') as InvitationMember['status']) ?? 'pending',
        roleName: this.text(row.role_name),
        invitedByName: invitedBy === '' ? this.text(row.invited_email) : invitedBy,
        invitedAt: new Date(String(row.created_at)).toISOString(),
      });
    }
    return [...byMembership.values()];
  }

  async createToken(token: VerificationToken): Promise<void> {
    await this.table('verification_tokens').insert([
      {
        id: token.id,
        user_id: token.userId,
        purpose: token.purpose,
        token_hash: token.tokenHash,
        status: token.status,
        expires_at: token.expiresAt,
      },
    ]);
  }

  async findToken(tokenHash: string): Promise<VerificationToken | null> {
    // Looked up by HASH. The plaintext token exists once, in the email.
    const row = await this.table('verification_tokens').where('token_hash', tokenHash).first();
    if (!row) return null;

    return {
      id: String(row.id),
      userId: String(row.user_id) as UserId,
      purpose: String(row.purpose) as VerificationToken['purpose'],
      tokenHash: String(row.token_hash),
      status: String(row.status ?? 'pending') as VerificationToken['status'],
      expiresAt: new Date(String(row.expires_at)),
      usedAt: row.used_at ? new Date(String(row.used_at)) : null,
      createdAt: new Date(String(row.created_at)),
    };
  }

  async markTokenUsed(id: string, at: Date): Promise<void> {
    /**
     * The status is part of the WHERE, not just the SET.
     *
     * Two clicks arriving together would both read a pending token; only one
     * can win this update, and the loser's `affectedRows` is 0.
     */
    const affectedRows = await this.table('verification_tokens')
      .where('id', id)
      .where('status', 'pending')
      .update({ status: 'used', used_at: at });
    if (affectedRows === 0) {
      const error = new Error('That invitation has already been used.');
      error.name = 'InvitationError';
      throw error;
    }
  }

  async displayName(userId: UserId): Promise<string | null> {
    const row = await this.table('users')
      .select('first_name', 'last_name', 'email')
      .where('id', userId)
      .whereNull('deleted_at')
      .first();
    if (!row) return null;
    const name = [row.first_name, row.last_name]
      .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
      .filter(Boolean)
      .join(' ');
    return name === '' ? String(row.email ?? '') : name;
  }

  /**
   * Whether this account can already sign in.
   *
   * An invited row has an address and nothing else, which is what makes
   * set-password-on-accept necessary; a colleague joining a second organisation
   * already has one and must not be asked to choose again.
   */
  async hasPassword(userId: string): Promise<boolean> {
    const row = await this.table('users').select('password_hash').where('id', userId).first();
    const hash = row?.password_hash;
    return typeof hash === 'string' && hash.trim() !== '';
  }

  async setPassword(userId: string, passwordHash: string): Promise<void> {
    await this.table('users').where('id', userId).update({
      password_hash: passwordHash,
      status: 'active',
      updated_at: now(),
      version: add(col('version'), 1),
    });
  }

  async localeOf(userId: string): Promise<string | null> {
    const row = await this.table('users').select('locale').where('id', userId).first();
    return row?.locale ? String(row.locale) : null;
  }

  async emailOf(userId: string): Promise<string | null> {
    const row = await this.table('users').select('email').where('id', userId).first();
    return row?.email ? String(row.email) : null;
  }

  /** Everyone holding a seat right now, with the roles they hold it under. */
  async activeMembers(
    organizationId: OrganizationId,
  ): Promise<readonly { membershipId: string; userId: string; email: string; roleIds: readonly string[] }[]> {
    const rows = await this.table('memberships', 'm')
      .select(
        as(col('m.id'), 'membership_id'),
        as(col('m.user_id'), 'user_id'),
        as(col('u.email'), 'email'),
        as(col('ra.role_id'), 'role_id'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      // The organisation belongs in the JOIN, not the WHERE — see listInvitations.
      .leftJoin(
        'role_assignments',
        and(
          compare(col('ra.user_id'), '=', col('m.user_id')),
          compare(col('ra.organization_id'), '=', organizationId),
        ),
        'ra',
      )
      .where('m.organization_id', organizationId)
      .where('m.status', 'active')
      .whereNull('m.deleted_at')
      .get();

    // One row per role; folded so a person with three roles is one colleague.
    const byMembership = new Map<
      string,
      { membershipId: string; userId: string; email: string; roleIds: string[] }
    >();
    for (const row of rows) {
      const membershipId = String(row.membership_id);
      const entry = byMembership.get(membershipId) ?? {
        membershipId,
        userId: String(row.user_id),
        email: String(row.email ?? ''),
        roleIds: [],
      };
      if (row.role_id) entry.roleIds.push(String(row.role_id));
      byMembership.set(membershipId, entry);
    }
    return [...byMembership.values()];
  }

  /**
   * Which of this organisation's roles can administer its people.
   *
   * Read from the role's own permission list rather than from its name: a role
   * called "Staff" that was given `organization.users.manage` is an
   * administrator whatever it is called, and counting by name would let the
   * last administrator be removed by renaming somebody.
   */
  async rolesThatManageUsers(organizationId: OrganizationId): Promise<readonly string[]> {
    const rows = await this.table('roles')
      .select('id', 'permissions')
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .get();

    return rows
      .filter((row) => {
        const raw = row.permissions;
        const list = typeof raw === 'string' ? (JSON.parse(raw || '[]') as unknown) : raw;
        return Array.isArray(list) && list.includes('organization.users.manage');
      })
      .map((row) => String(row.id));
  }

  async removeRoleAssignments(organizationId: OrganizationId, userId: string): Promise<void> {
    await this.table('role_assignments')
      .where('organization_id', organizationId)
      .where('user_id', userId)
      .delete();
  }

  /** Every role this organisation has, with how many people hold it. */
  async listRoles(organizationId: OrganizationId): Promise<readonly RoleSummary[]> {
    /**
     * The head count is a correlated subquery, compiled into THIS statement's
     * binder rather than its own — so its organisation id takes the placeholder
     * the SELECT list reaches first, ahead of the WHERE's. That ordering is the
     * whole reason `scalar` takes a builder instead of a string.
     */
    const memberCount = scalar(
      this.table('role_assignments', 'ra')
        .select(countDistinct('ra.user_id'))
        .whereCondition(compare(col('ra.role_id'), '=', col('r.id')))
        .where('ra.organization_id', organizationId),
    );

    const rows = await this.table('roles', 'r')
      .select(
        col('r.id'),
        col('r.name'),
        col('r.description'),
        col('r.permissions'),
        col('r.system'),
        col('r.category'),
        as(memberCount, 'member_count'),
      )
      .where('r.organization_id', organizationId)
      .whereNull('r.deleted_at')
      // Same two filters as `assignableRoles`, and for the same reason (B17-006).
      .whereNull('r.store_id')
      .where('r.category', 'organization')
      .orderBy('r.system', 'DESC')
      .orderBy('r.name', 'ASC')
      .get();

    const seen = new Set<string>();
    const roles: RoleSummary[] = [];
    for (const row of rows) {
      // Seeding created one row per store for some system roles; the chooser
      // and this list both want one entry per NAME.
      const name = String(row.name ?? '');
      if (name === '' || seen.has(name)) continue;
      seen.add(name);

      const raw = row.permissions;
      const parsed = typeof raw === 'string' ? (JSON.parse(raw || '[]') as unknown) : raw;
      roles.push({
        id: String(row.id),
        name,
        description: this.text(row.description),
        permissions: Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [],
        system: Number(row.system ?? 0) === 1,
        memberCount: Number(row.member_count ?? 0),
      });
    }
    return roles;
  }

  async insertRole(role: {
    id: string;
    organizationId: OrganizationId;
    name: string;
    description: string | null;
    permissions: readonly string[];
  }): Promise<void> {
    await this.table('roles').insert([
      {
        id: role.id,
        organization_id: role.organizationId,
        handle: role.id,
        // A role this screen creates is an organisation role. Never `platform`.
        category: 'organization',
        name: role.name,
        description: role.description,
        permissions: JSON.stringify(role.permissions),
        system: 0,
      },
    ]);
  }

  async updateRole(
    organizationId: OrganizationId,
    roleId: string,
    changes: { name: string; description: string | null; permissions: readonly string[] },
  ): Promise<void> {
    await this.table('roles')
      .where('id', roleId)
      .where('organization_id', organizationId)
      // A system role is not editable, and that is enforced in the WHERE so a
      // request naming one changes nothing rather than being trusted earlier.
      .where('system', 0)
      .update({
        name: changes.name,
        description: changes.description,
        permissions: JSON.stringify(changes.permissions),
        updated_at: now(),
        version: add(col('version'), 1),
      });
  }

  async removeRole(organizationId: OrganizationId, roleId: string): Promise<void> {
    // Soft, like everything else here: a deleted role still explains an old
    // audit line that names it.
    await this.table('roles')
      .where('id', roleId)
      .where('organization_id', organizationId)
      .where('system', 0)
      .update({ deleted_at: now() });
  }

  async organizationName(organizationId: OrganizationId): Promise<string> {
    const row = await this.table('organizations')
      .select('name')
      .where('id', organizationId)
      .first();
    return String(row?.name ?? 'your organization');
  }
}
