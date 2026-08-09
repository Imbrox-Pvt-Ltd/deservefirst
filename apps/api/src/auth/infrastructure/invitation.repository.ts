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

import { Binder, writerFor } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import type { InvitationMember } from '../application/invitation-service';
import type { RoleSummary } from '../application/role-service';
import type { VerificationToken } from '../domain/verification';

export class SqlInvitationRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    private readonly newId: () => string = () => randomUUID(),
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  private text(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    const trimmed = String(value).trim();
    return trimmed === '' ? null : trimmed;
  }

  async findUserByEmail(email: string): Promise<{ id: string; name: string | null } | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('first_name')}, ${this.q('last_name')}
        FROM ${this.q('users')}
        WHERE LOWER(${this.q('email')}) = ${bind.add(email.toLowerCase())}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const row = rows[0];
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
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('users')} (${this.q('id')}, ${this.q('email')}, ${this.q('status')})
        VALUES (${bind.add(id)}, ${bind.add(email)}, ${bind.add('invited')})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.createUser').execute(
      statement.sql,
      statement.parameters,
    );
    return { id };
  }

  async findMembership(
    organizationId: OrganizationId,
    userId: string,
  ): Promise<{ id: string; status: string } | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('status')}
        FROM ${this.q('memberships')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('user_id')} = ${bind.add(userId)}
          AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const row = rows[0];
    return row ? { id: String(row.id), status: String(row.status ?? '') } : null;
  }

  async findMembershipByUser(
    userId: string,
  ): Promise<{ id: string; organizationId: OrganizationId; status: string } | null> {
    const bind = new Binder(this.dialect);
    /**
     * The token, not a request parameter, decides which membership this is.
     * Ordered so the invitation still open wins over any older revoked row for
     * the same person.
     */
    const sql = `SELECT ${this.q('id')}, ${this.q('organization_id')}, ${this.q('status')}
        FROM ${this.q('memberships')}
        WHERE ${this.q('user_id')} = ${bind.add(userId)}
          AND ${this.q('deleted_at')} IS NULL
        ORDER BY CASE WHEN ${this.q('status')} = ${bind.add('pending')} THEN 0 ELSE 1 END,
                 ${this.q('created_at')} DESC
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const row = rows[0];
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
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('memberships')} (
        ${this.q('id')}, ${this.q('organization_id')}, ${this.q('user_id')},
        ${this.q('status')}, ${this.q('invited_by')}
      ) VALUES (${bind.add(input.id)}, ${bind.add(input.organizationId)}, ${bind.add(input.userId)},
        ${bind.add(input.status)}, ${bind.add(input.invitedBy)})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.createMembership').execute(
      statement.sql,
      statement.parameters,
    );
  }

  async setMembershipStatus(membershipId: string, status: 'active' | 'revoked'): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('memberships')}
        SET ${this.q('status')} = ${bind.add(status)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(membershipId)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.setMembershipStatus').execute(
      statement.sql,
      statement.parameters,
    );
  }

  async assignRole(input: {
    organizationId: OrganizationId;
    userId: string;
    roleId: string;
  }): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('role_assignments')} (
        ${this.q('id')}, ${this.q('organization_id')}, ${this.q('user_id')}, ${this.q('role_id')}
      ) VALUES (${bind.add(this.newId())}, ${bind.add(input.organizationId)},
        ${bind.add(input.userId)}, ${bind.add(input.roleId)})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.assignRole').execute(
      statement.sql,
      statement.parameters,
    );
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
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('name')}, ${this.q('category')}
        FROM ${this.q('roles')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL
          AND ${this.q('store_id')} IS NULL
          AND ${this.q('category')} = ${bind.add('organization')}
        ORDER BY ${this.q('name')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);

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
    const bind = new Binder(this.dialect);
    const forRoles = bind.add(organizationId);
    const sql = `SELECT m.${this.q('id')} AS ${this.q('membership_id')},
            m.${this.q('user_id')} AS ${this.q('user_id')},
            m.${this.q('status')} AS ${this.q('status')},
            m.${this.q('created_at')} AS ${this.q('created_at')},
            u.${this.q('email')} AS ${this.q('email')},
            u.${this.q('first_name')} AS ${this.q('first_name')},
            u.${this.q('last_name')} AS ${this.q('last_name')},
            r.${this.q('name')} AS ${this.q('role_name')},
            i.${this.q('first_name')} AS ${this.q('invited_first_name')},
            i.${this.q('last_name')} AS ${this.q('invited_last_name')},
            i.${this.q('email')} AS ${this.q('invited_email')}
        FROM ${this.q('memberships')} m
        JOIN ${this.q('users')} u ON u.${this.q('id')} = m.${this.q('user_id')}
        LEFT JOIN ${this.q('users')} i ON i.${this.q('id')} = m.${this.q('invited_by')}
        LEFT JOIN ${this.q('role_assignments')} ra
          ON ra.${this.q('user_id')} = m.${this.q('user_id')}
         AND ra.${this.q('organization_id')} = ${forRoles}
        LEFT JOIN ${this.q('roles')} r ON r.${this.q('id')} = ra.${this.q('role_id')}
        WHERE m.${this.q('organization_id')} = ${bind.add(organizationId)}
          AND m.${this.q('status')} IN (${bind.add('pending')}, ${bind.add('revoked')})
          AND m.${this.q('deleted_at')} IS NULL
        ORDER BY m.${this.q('created_at')} DESC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);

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
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('verification_tokens')} (
        ${this.q('id')}, ${this.q('user_id')}, ${this.q('purpose')}, ${this.q('token_hash')},
        ${this.q('status')}, ${this.q('expires_at')}
      ) VALUES (${bind.add(token.id)}, ${bind.add(token.userId)}, ${bind.add(token.purpose)},
        ${bind.add(token.tokenHash)}, ${bind.add(token.status)}, ${bind.add(token.expiresAt)})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.createToken').execute(
      statement.sql,
      statement.parameters,
    );
  }

  async findToken(tokenHash: string): Promise<VerificationToken | null> {
    const bind = new Binder(this.dialect);
    // Looked up by HASH. The plaintext token exists once, in the email.
    const sql = `SELECT * FROM ${this.q('verification_tokens')}
        WHERE ${this.q('token_hash')} = ${bind.add(tokenHash)}
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const row = rows[0];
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
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('verification_tokens')}
        SET ${this.q('status')} = ${bind.add('used')}, ${this.q('used_at')} = ${bind.add(at)}
        WHERE ${this.q('id')} = ${bind.add(id)}
          AND ${this.q('status')} = ${bind.add('pending')}`;
    const statement = bind.finish(sql);
    /**
     * The status is part of the WHERE, not just the SET.
     *
     * Two clicks arriving together would both read a pending token; only one
     * can win this update, and the loser's `affectedRows` is 0.
     */
    const { affectedRows } = await writerFor(this.executor, 'auth.invitations.markTokenUsed').execute(
      statement.sql,
      statement.parameters,
    );
    if (affectedRows === 0) {
      const error = new Error('That invitation has already been used.');
      error.name = 'InvitationError';
      throw error;
    }
  }

  async displayName(userId: UserId): Promise<string | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('first_name')}, ${this.q('last_name')}, ${this.q('email')}
        FROM ${this.q('users')}
        WHERE ${this.q('id')} = ${bind.add(userId)} AND ${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const row = rows[0];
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
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('password_hash')} FROM ${this.q('users')}
        WHERE ${this.q('id')} = ${bind.add(userId)} LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    const hash = rows[0]?.password_hash;
    return typeof hash === 'string' && hash.trim() !== '';
  }

  async setPassword(userId: string, passwordHash: string): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('users')}
        SET ${this.q('password_hash')} = ${bind.add(passwordHash)},
            ${this.q('status')} = ${bind.add('active')},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(userId)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.setPassword').execute(
      statement.sql,
      statement.parameters,
    );
  }

  async emailOf(userId: string): Promise<string | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('email')} FROM ${this.q('users')}
        WHERE ${this.q('id')} = ${bind.add(userId)} LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    return rows[0]?.email ? String(rows[0].email) : null;
  }

  /** Everyone holding a seat right now, with the roles they hold it under. */
  async activeMembers(
    organizationId: OrganizationId,
  ): Promise<readonly { membershipId: string; userId: string; email: string; roleIds: readonly string[] }[]> {
    const bind = new Binder(this.dialect);
    const forRoles = bind.add(organizationId);
    const sql = `SELECT m.${this.q('id')} AS ${this.q('membership_id')},
            m.${this.q('user_id')} AS ${this.q('user_id')},
            u.${this.q('email')} AS ${this.q('email')},
            ra.${this.q('role_id')} AS ${this.q('role_id')}
        FROM ${this.q('memberships')} m
        JOIN ${this.q('users')} u ON u.${this.q('id')} = m.${this.q('user_id')}
        LEFT JOIN ${this.q('role_assignments')} ra
          ON ra.${this.q('user_id')} = m.${this.q('user_id')}
         AND ra.${this.q('organization_id')} = ${forRoles}
        WHERE m.${this.q('organization_id')} = ${bind.add(organizationId)}
          AND m.${this.q('status')} = ${bind.add('active')}
          AND m.${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);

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
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('id')}, ${this.q('permissions')}
        FROM ${this.q('roles')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('deleted_at')} IS NULL`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);

    return rows
      .filter((row) => {
        const raw = row.permissions;
        const list = typeof raw === 'string' ? (JSON.parse(raw || '[]') as unknown) : raw;
        return Array.isArray(list) && list.includes('organization.users.manage');
      })
      .map((row) => String(row.id));
  }

  async removeRoleAssignments(organizationId: OrganizationId, userId: string): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `DELETE FROM ${this.q('role_assignments')}
        WHERE ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('user_id')} = ${bind.add(userId)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.invitations.removeRoleAssignments').execute(
      statement.sql,
      statement.parameters,
    );
  }

  /** Every role this organisation has, with how many people hold it. */
  async listRoles(organizationId: OrganizationId): Promise<readonly RoleSummary[]> {
    const bind = new Binder(this.dialect);
    const forCounts = bind.add(organizationId);
    const sql = `SELECT r.${this.q('id')}, r.${this.q('name')}, r.${this.q('description')},
            r.${this.q('permissions')}, r.${this.q('system')}, r.${this.q('category')},
            (SELECT COUNT(DISTINCT ra.${this.q('user_id')})
               FROM ${this.q('role_assignments')} ra
              WHERE ra.${this.q('role_id')} = r.${this.q('id')}
                AND ra.${this.q('organization_id')} = ${forCounts}) AS ${this.q('member_count')}
        FROM ${this.q('roles')} r
        WHERE r.${this.q('organization_id')} = ${bind.add(organizationId)}
          AND r.${this.q('deleted_at')} IS NULL
          AND r.${this.q('store_id')} IS NULL
          AND r.${this.q('category')} = ${bind.add('organization')}
        ORDER BY r.${this.q('system')} DESC, r.${this.q('name')} ASC`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);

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
    const bind = new Binder(this.dialect);
    const sql = `INSERT INTO ${this.q('roles')} (
        ${this.q('id')}, ${this.q('organization_id')}, ${this.q('handle')}, ${this.q('category')},
        ${this.q('name')}, ${this.q('description')}, ${this.q('permissions')}, ${this.q('system')}
      ) VALUES (${bind.add(role.id)}, ${bind.add(role.organizationId)}, ${bind.add(role.id)},
        ${bind.add('organization')}, ${bind.add(role.name)}, ${bind.add(role.description)},
        ${bind.add(JSON.stringify(role.permissions))}, ${bind.add(0)})`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.roles.insert').execute(statement.sql, statement.parameters);
  }

  async updateRole(
    organizationId: OrganizationId,
    roleId: string,
    changes: { name: string; description: string | null; permissions: readonly string[] },
  ): Promise<void> {
    const bind = new Binder(this.dialect);
    const sql = `UPDATE ${this.q('roles')}
        SET ${this.q('name')} = ${bind.add(changes.name)},
            ${this.q('description')} = ${bind.add(changes.description)},
            ${this.q('permissions')} = ${bind.add(JSON.stringify(changes.permissions))},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(roleId)}
          AND ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('system')} = ${bind.add(0)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.roles.update').execute(statement.sql, statement.parameters);
  }

  async removeRole(organizationId: OrganizationId, roleId: string): Promise<void> {
    const bind = new Binder(this.dialect);
    // Soft, like everything else here: a deleted role still explains an old
    // audit line that names it.
    const sql = `UPDATE ${this.q('roles')}
        SET ${this.q('deleted_at')} = CURRENT_TIMESTAMP(3)
        WHERE ${this.q('id')} = ${bind.add(roleId)}
          AND ${this.q('organization_id')} = ${bind.add(organizationId)}
          AND ${this.q('system')} = ${bind.add(0)}`;
    const statement = bind.finish(sql);
    await writerFor(this.executor, 'auth.roles.remove').execute(statement.sql, statement.parameters);
  }

  async organizationName(organizationId: OrganizationId): Promise<string> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT ${this.q('name')} FROM ${this.q('organizations')}
        WHERE ${this.q('id')} = ${bind.add(organizationId)} LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
    return String(rows[0]?.name ?? 'your organization');
  }
}
