/**
 * Auth · infrastructure/staff-access.repository.ts
 * Seats and roles of one organisation, read and changed as one unit.
 *
 * Every change runs inside `exclusively`, which takes the organisation's row
 * first. Two administrators acting on each other, or one invitation sent
 * twice, are then decided one after the other, each on what the last one left.
 *
 * Organisation-scoped by hand: these tables carry no store predicate the
 * adapter could add, so `organization_id` is in every statement below.
 * Layer: infrastructure.
 */

import { createHash, randomUUID } from 'node:crypto';

import type { OrganizationId } from '@deservefirst/contracts';
import { fullName } from '@deservefirst/contracts';

import { add, as, ciEquals, col, compare, inList, isNull, now, or, type Query } from '../../core/query';
import type {
  InvitationMember,
  OpenInvitation,
  StaffRecords,
} from '../application/staff-ports';
import {
  READY_MADE_ROLES,
  NOT_STORED,
  notStoredId,
  presetHandle,
  presetOf,
  type HeldRole,
  type StaffRole,
  type StaffSeat,
  type StaffStore,
} from '../domain';

type Row = Record<string, unknown>;

const permissionsOf = (raw: unknown): readonly string[] => {
  const list = typeof raw === 'string' ? (JSON.parse(raw || '[]') as unknown) : raw;
  return Array.isArray(list) ? list.map(String) : [];
};

const textOf = (value: unknown): string | null =>
  value === null || value === undefined || String(value).trim() === '' ? null : String(value);

export class SqlStaffAccessRepository {
  constructor(
    private readonly query: Query,
    /** Everything a store's role may hold, as the installed modules declare it. */
    private readonly storePermissions: () => readonly string[],
  ) {}

  /** Reads alone, for a screen. */
  records(organizationId: OrganizationId): StaffRecords {
    return new OrganizationRecords(this.query, organizationId, this.storePermissions);
  }

  exclusively<T>(
    organizationId: OrganizationId,
    /** `tx`: for another repository that has to write under the same lock. */
    body: (records: StaffRecords, tx: Query) => Promise<T>,
  ): Promise<T> {
    return this.query.transaction(async (tx) => {
      await tx
        .table('organizations', { scope: 'none' })
        .where('id', organizationId)
        .update({ updated_at: now() });
      return body(new OrganizationRecords(tx, organizationId, this.storePermissions), tx);
    });
  }

  /** The invitation a link opened. The link decides, never the request. */
  async invitationOf(token: { id: string; userId: string }): Promise<OpenInvitation | null> {
    const seats = () =>
      this.query
        .table<Row>('memberships', { scope: 'none' })
        .select('organization_id', 'store_id', 'status')
        .where('user_id', token.userId)
        .whereNull('deleted_at');
    let rows = await seats().where('invitation_id', token.id).get();
    // Sent before seats named the link that opened them, or the store.
    if (rows.length === 0) {
      rows = await seats().whereNull('invitation_id').whereNull('store_id').orderBy('created_at', 'DESC').limit(1).get();
    }
    const first = rows[0];
    if (!first) return null;

    const organizationId = String(first.organization_id) as OrganizationId;
    const storeIds = rows.map((row) => String(row.store_id));
    const records = this.records(organizationId);
    const role = (await records.rolesOf(token.userId))[0] ?? null;
    return {
      organizationId,
      status: rows.some((row) => row.status === 'pending') ? 'pending' : String(first.status),
      storeNames: (await records.stores())
        .filter((store) => storeIds.includes(store.id))
        .map((store) => store.name),
      role: role && { name: role.name, preset: role.preset, system: role.system },
      wholeOrganization: role !== null && role.storeId === null && first.store_id !== null,
    };
  }
}

class OrganizationRecords implements StaffRecords {
  constructor(
    private readonly query: Query,
    private readonly organizationId: OrganizationId,
    private readonly storePermissions: () => readonly string[],
  ) {}

  private ours(table: string, alias?: string) {
    return this.query
      .table<Row>(table, { scope: 'none', ...(alias ? { alias } : {}) })
      .where(alias ? `${alias}.organization_id` : 'organization_id', this.organizationId);
  }

  async stores(): Promise<readonly StaffStore[]> {
    const rows = await this.ours('stores')
      .select('id', 'name')
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .get();
    return rows.map((row) => ({ id: String(row.id), name: String(row.name ?? '') }));
  }

  async rolesOf(userId?: string): Promise<readonly (HeldRole & { userId: string })[]> {
    const held = this.ours('role_assignments', 'ra')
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

  async seats(): Promise<readonly StaffSeat[]> {
    const [members, roles, stores] = [
      await this.ours('memberships', 'm')
        .select(
          as(col('m.user_id'), 'user_id'),
          as(col('m.store_id'), 'store_id'),
          as(col('u.email'), 'email'),
          as(col('u.first_name'), 'first_name'),
          as(col('u.last_name'), 'last_name'),
          as(col('u.status'), 'account_status'),
        )
        .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
        .where('m.status', 'active')
        .whereNull('m.deleted_at')
        .whereNull('u.deleted_at')
        .orderBy('u.email', 'ASC')
        .get(),
      await this.rolesOf(),
      new Set((await this.stores()).map((store) => store.id)),
    ] as const;

    const people = new Map<string, StaffSeat & { storeIds: string[] }>();
    for (const row of members) {
      const userId = String(row.user_id);
      const person = people.get(userId) ?? {
        userId,
        email: String(row.email ?? ''),
        name: fullName({ firstName: row.first_name, lastName: row.last_name }),
        storeIds: [],
        roles: roles.filter((role) => role.userId === userId),
        canSignIn: row.account_status !== 'suspended',
      };
      const storeId = textOf(row.store_id);
      if (storeId && stores.has(storeId) && !person.storeIds.includes(storeId)) {
        person.storeIds.push(storeId);
      }
      people.set(userId, person);
    }
    return [...people.values()];
  }

  /**
   * What may be handed out: this organisation's own roles, and the ready-made
   * ones it has not used yet.
   *
   * ORGANISATION-category rows only (B17-006). A `platform` role is stored in
   * an organisation like any other, and listing it here once let a merchant
   * mint a platform operator from a dropdown.
   */
  async roles(): Promise<readonly StaffRole[]> {
    const rows = await this.ours('roles')
      .select('id', 'name', 'handle', 'system', 'permissions')
      .whereNull('deleted_at')
      .whereNull('store_id')
      .where('category', 'organization')
      .orderBy('name', 'ASC')
      .get();

    const roles = new Map<string, StaffRole>();
    for (const row of rows) {
      const name = String(row.name ?? '');
      // One entry per name: seeding once left many rows with the same one.
      if (name === '' || roles.has(name.toLowerCase())) continue;
      roles.set(name.toLowerCase(), {
        id: String(row.id),
        name,
        preset: presetOf(row.handle, name),
        system: Boolean(row.system),
        permissions: permissionsOf(row.permissions),
      });
    }
    // One that was used and then renamed is the organisation's own by now.
    const used = new Set(rows.map((row) => String(row.handle ?? '')));
    const unused = READY_MADE_ROLES.filter(
      (role) => !used.has(presetHandle(role.preset)) && !roles.has(role.name.toLowerCase()),
    ).map((role) => ({
      ...role,
      permissions: role.permissions === 'store' ? this.storePermissions() : role.permissions,
      id: notStoredId(role.preset),
      system: false,
    }));
    return [...unused, ...roles.values()];
  }

  /** The id to assign. A ready-made role becomes a row the first time it is given. */
  async storedRoleId(role: StaffRole): Promise<string> {
    if (!role.id.startsWith(NOT_STORED)) return role.id;
    const handle = presetHandle(role.id.slice(NOT_STORED.length));
    const contents = {
      name: role.name,
      permissions: JSON.stringify(role.permissions),
      deleted_at: null,
      updated_at: now(),
    };
    // Deleted once: its handle is still taken, so the row comes back as it was made.
    const existing = await this.ours('roles').select('id').where('handle', handle).first();
    if (existing) {
      await this.ours('roles').where('id', String(existing.id)).update(contents);
      return String(existing.id);
    }
    const id = createHash('sha256').update(`${this.organizationId}:${handle}`).digest('hex').slice(0, 32);
    await this.query.table('roles', { scope: 'none' }).insert([
      {
        id,
        organization_id: this.organizationId,
        handle,
        category: 'organization',
        name: role.name,
        permissions: contents.permissions,
        system: 0,
      },
    ]);
    return id;
  }

  // --- changing --------------------------------------------------------------

  async clearRoles(userId: string, where: 'everywhere' | 'organization' | readonly string[]): Promise<void> {
    const held = this.ours('role_assignments').where('user_id', userId);
    if (where === 'organization') held.whereNull('store_id');
    else if (where !== 'everywhere') {
      if (where.length === 0) return;
      held.whereIn('store_id', [...where]);
    }
    await held.delete();
  }

  async addRole(userId: string, roleId: string, storeId: string | null): Promise<void> {
    await this.query.table('role_assignments', { scope: 'none' }).insert([
      {
        id: randomUUID(),
        organization_id: this.organizationId,
        user_id: userId,
        role_id: roleId,
        store_id: storeId,
      },
    ]);
  }

  async addSeats(
    userId: string,
    storeIds: readonly string[],
    seat: { status: 'active' | 'pending'; invitedBy: string | null; invitationId: string | null },
  ): Promise<readonly string[]> {
    const rows = storeIds.map((storeId) => ({
      id: randomUUID(),
      organization_id: this.organizationId,
      user_id: userId,
      store_id: storeId,
      status: seat.status,
      invited_by: seat.invitedBy,
      invitation_id: seat.invitationId,
    }));
    if (rows.length > 0) await this.query.table('memberships', { scope: 'none' }).insert(rows);
    return rows.map((row) => row.id);
  }

  /**
   * Ended and put away. A withdrawn invitation stays listed as one; a seat that
   * was used and taken back is not an invitation.
   */
  async endSeats(userId: string, which: 'everywhere' | 'storeless' | readonly string[]): Promise<void> {
    const seats = this.ours('memberships')
      .where('user_id', userId)
      .where('status', 'active')
      .whereNull('deleted_at');
    if (which === 'storeless') seats.whereNull('store_id');
    else if (which !== 'everywhere') {
      if (which.length === 0) return;
      seats.whereIn('store_id', [...which]);
    }
    await seats.update({
      status: 'revoked',
      deleted_at: now(),
      updated_at: now(),
      version: add(col('version'), 1),
    });
  }

  // --- invitations -----------------------------------------------------------

  async accountFor(email: string): Promise<{ id: string; name: string | null } | null> {
    // Across organisations on purpose: "has this person an account" has to be.
    // It answers an id and a name, and never where else they work.
    const row = await this.query
      .table<Row>('users', { scope: 'none' })
      .select('id', 'first_name', 'last_name')
      .whereCondition(ciEquals('email', email))
      .whereNull('deleted_at')
      .first();
    return row
      ? {
          id: String(row.id),
          name: fullName({ firstName: row.first_name, lastName: row.last_name }),
        }
      : null;
  }

  /** An address and nothing else, held for somebody who has not arrived yet. */
  async createAccount(email: string): Promise<{ id: string }> {
    const id = randomUUID();
    await this.query.table('users', { scope: 'none' }).insert([{ id, email, status: 'invited' }]);
    return { id };
  }

  async isInvited(userId: string): Promise<boolean> {
    return (
      (await this.ours('memberships')
        .where('user_id', userId)
        .where('status', 'pending')
        .whereNull('deleted_at')
        .count()) > 0
    );
  }

  async invitations(): Promise<readonly InvitationMember[]> {
    const rows = await this.ours('memberships', 'm')
      .select(
        as(col('m.id'), 'membership_id'),
        as(col('m.user_id'), 'user_id'),
        as(col('m.store_id'), 'store_id'),
        as(col('m.status'), 'status'),
        as(col('m.invitation_id'), 'invitation_id'),
        as(col('m.created_at'), 'created_at'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('i.first_name'), 'invited_first_name'),
        as(col('i.last_name'), 'invited_last_name'),
        as(col('i.email'), 'invited_email'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      // LEFT: an invitation outlives whoever sent it.
      .leftJoin('users', compare(col('i.id'), '=', col('m.invited_by')), 'i')
      .whereCondition(inList(col('m.status'), ['pending', 'undelivered', 'revoked']))
      .whereNull('m.deleted_at')
      .orderBy('m.created_at', 'DESC')
      // The seats of one invitation are made in the same instant, and the first
      // names it. Without this the name could change, and a screen would throw
      // away what is being typed beside it.
      .orderBy('m.id', 'DESC')
      .get();
    const roles = await this.rolesOf();

    const list = new Map<string, InvitationMember & { storeIds: string[] }>();
    for (const row of rows) {
      const key = textOf(row.invitation_id) ?? String(row.membership_id);
      const storeId = textOf(row.store_id);
      const listed = list.get(key);
      if (listed) {
        if (storeId) listed.storeIds.push(storeId);
        continue;
      }
      const userId = String(row.user_id);
      const status = row.status as InvitationMember['status'];
      const role = status === 'revoked' ? undefined : roles.find((held) => held.userId === userId);
      list.set(key, {
        membershipId: String(row.membership_id),
        userId,
        email: String(row.email ?? ''),
        name: fullName({ firstName: row.first_name, lastName: row.last_name }),
        status,
        roleId: role?.roleId ?? null,
        roleName: role?.name ?? null,
        rolePreset: role?.preset ?? null,
        roleSystem: role?.system ?? false,
        storeIds: storeId ? [storeId] : [],
        wholeOrganization: role !== undefined && role.storeId === null && storeId !== null,
        invitedByName:
          fullName({ firstName: row.invited_first_name, lastName: row.invited_last_name }) ??
          textOf(row.invited_email),
        invitedAt: new Date(row.created_at as string | Date).toISOString(),
      });
    }
    return [...list.values()];
  }

  /** Closes the invitation, everything it promised, and the link itself. */
  async closeInvitation(membershipId: string, as: 'revoked' | 'undelivered' = 'revoked'): Promise<void> {
    const row = await this.ours('memberships')
      .select('user_id', 'invitation_id')
      .where('id', membershipId)
      .first();
    if (!row) return;
    const link = textOf(row.invitation_id);
    const seats = this.ours('memberships').whereIn('status', ['pending', 'undelivered']);
    if (link) seats.where('invitation_id', link);
    else seats.where('id', membershipId);
    await seats.update({ status: as, updated_at: now(), version: add(col('version'), 1) });
    // Somebody still waiting to join holds no other role here. One whose email
    // came back keeps it beside the closed seats, where it grants nothing, so
    // that sending again gives what was meant the first time.
    if (as === 'revoked') await this.clearRoles(String(row.user_id), 'everywhere');
    if (link) {
      await this.query
        .table('verification_tokens', { scope: 'none' })
        .where('id', link)
        .where('status', 'pending')
        .update({ status: 'revoked' });
    }
  }

  /** An invitation that never arrived, replaced by one that was sent since. */
  async replaceUndelivered(userId: string): Promise<void> {
    await this.ours('memberships')
      .where('user_id', userId)
      .where('status', 'undelivered')
      .update({ status: 'revoked', deleted_at: now(), updated_at: now() });
  }

  async saveLink(link: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.query.table('verification_tokens', { scope: 'none' }).insert([
      {
        id: link.id,
        user_id: link.userId,
        purpose: 'invitation',
        token_hash: link.tokenHash,
        status: 'pending',
        expires_at: link.expiresAt,
      },
    ]);
  }

  /** False when somebody else spent it first: the status is in the WHERE. */
  async spendLink(id: string, at: Date): Promise<boolean> {
    return (
      (await this.query
        .table('verification_tokens', { scope: 'none' })
        .where('id', id)
        .where('status', 'pending')
        .update({ status: 'used', used_at: at })) > 0
    );
  }

  /** How many seats the link opened. None means it was withdrawn meanwhile. */
  async openSeats(link: { id: string; userId: string }): Promise<number> {
    const waiting = () =>
      this.ours('memberships')
        .where('user_id', link.userId)
        .where('status', 'pending')
        .whereNull('deleted_at');
    const active = { status: 'active', updated_at: now(), version: add(col('version'), 1) };
    const opened = await waiting().where('invitation_id', link.id).update(active);
    return opened > 0
      ? opened
      : waiting().whereNull('invitation_id').whereNull('store_id').update(active);
  }

  async completeAccount(
    userId: string,
    account: {
      passwordHash: string;
      firstName: string | null;
      lastName: string | null;
      locale: string | null;
    },
  ): Promise<void> {
    const theirs = () => this.query.table('users', { scope: 'none' }).where('id', userId);
    // Only from `invited`: an account an operator stopped is not reopened by a link.
    await theirs().where('status', 'invited').update({ status: 'active' });
    // The link went to this address and nowhere else, so following it confirms it.
    await theirs().whereNull('email_verified_at').update({ email_verified_at: now() });
    await theirs().update({
      password_hash: account.passwordHash,
      ...(account.firstName ? { first_name: account.firstName } : {}),
      ...(account.lastName ? { last_name: account.lastName } : {}),
      ...(account.locale ? { locale: account.locale } : {}),
      updated_at: now(),
      version: add(col('version'), 1),
    });
  }
}
