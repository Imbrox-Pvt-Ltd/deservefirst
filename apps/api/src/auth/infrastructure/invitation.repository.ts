/**
 * Auth · infrastructure/invitation.repository.ts
 * An organisation's roles, and the few facts an invitation link is read with.
 *
 * Every statement here is constrained by the organisation the caller belongs
 * to. Seats, and who holds which role where, are in
 * `staff-access.repository.ts`.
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
import type { RoleSummary } from '../application/role-service';
import { presetOf } from '../domain/store-access';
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

  async localeOf(userId: string): Promise<string | null> {
    const row = await this.table('users').select('locale').where('id', userId).first();
    return row?.locale ? String(row.locale) : null;
  }

  async emailOf(userId: string): Promise<string | null> {
    const row = await this.table('users').select('email').where('id', userId).first();
    return row?.email ? String(row.email) : null;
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
        col('r.handle'),
        col('r.description'),
        col('r.permissions'),
        col('r.system'),
        col('r.category'),
        as(memberCount, 'member_count'),
      )
      .where('r.organization_id', organizationId)
      .whereNull('r.deleted_at')
      // The same two filters as the roles one may give, and for the same reason (B17-006).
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
        preset: presetOf(row.handle, name),
      });
    }
    return roles;
  }

  async heldInStores(organizationId: OrganizationId, roleId: string): Promise<boolean> {
    return (
      (await this.table('role_assignments')
        .where('organization_id', organizationId)
        .where('role_id', roleId)
        .whereNotNull('store_id')
        .count()) > 0
    );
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
