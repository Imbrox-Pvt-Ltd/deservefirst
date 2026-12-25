/**
 * Auth · infrastructure/organization-security.repository.ts
 * What an organization asks of whoever comes in, and who has changed what there.
 *
 * Every statement names the organization. The one a rule is read for comes from
 * a session or a token, never from an address or a body.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { Allowed, GivesAccess } from '../../core/lasting-access';
import { add, as, col, compare, now, type Query } from '../../core/query';
import type { ActivityPage, OrganizationSecurityRecords, RulesChange, SecurityState } from '../application';
import { fullName } from '@deservefirst/contracts';
import type { NetworkPolicy, OrganizationRules, PolicyAudience, PolicyDraft } from '../domain';
import { heldRoles } from './held-roles';
import { parseJsonArray } from './json-array';

type Row = Record<string, unknown>;

const toPolicy = (row: Row): NetworkPolicy => ({
  id: String(row.id),
  name: String(row.name ?? ''),
  addresses: parseJsonArray(row.allowed_addresses),
  appliesTo: String(row.applies_to) as PolicyAudience,
  enabled: Boolean(Number(row.enabled)),
  version: Number(row.version ?? 1),
});

export class SqlOrganizationSecurity implements OrganizationSecurityRecords {
  constructor(
    private readonly query: Query,
    private readonly access: Pick<GivesAccess, 'give'>,
  ) {}

  private from(name: string, query: Query = this.query, alias?: string) {
    return query.table<Row>(name, { scope: 'none', ...(alias ? { alias } : {}) });
  }

  async organizationOf(of: { readonly storeId: string } | { readonly partnerId: string }): Promise<string | null> {
    const row = await ('storeId' in of
      ? this.from('stores').select('organization_id').where('id', of.storeId).first()
      : this.from('partners').select('organization_id').where('id', of.partnerId).first());
    return row?.organization_id ? String(row.organization_id) : null;
  }

  async rules(organizationId: string, query: Query = this.query): Promise<OrganizationRules> {
    const [organization, policies] = [
      await this.from('organizations', query).select('require_secure_sign_in').where('id', organizationId).first(),
      await this.policies(organizationId, query),
    ];
    return { requireSecureSignIn: Boolean(Number(organization?.require_secure_sign_in ?? 0)), policies };
  }

  async policies(organizationId: string, query: Query = this.query): Promise<readonly NetworkPolicy[]> {
    const rows = await this.from('network_policies', query)
      .where('organization_id', organizationId)
      .orderBy('name', 'ASC')
      .orderBy('id', 'ASC')
      .get();
    return rows.map(toPolicy);
  }

  async state(organizationId: string): Promise<SecurityState> {
    const [organization, rows] = await Promise.all([
      this.from('organizations').select('require_secure_sign_in').where('id', organizationId).first(),
      this.from('memberships', this.query, 'm')
        .select(as(col('m.user_id'), 'user_id'), as(col('u.mfa_enabled'), 'mfa_enabled'))
        .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
        .where('m.organization_id', organizationId)
        .where('m.status', 'active')
        .whereNull('m.deleted_at')
        .whereNull('u.deleted_at')
        .get(),
    ]);
    const people = new Map(rows.map((row) => [String(row.user_id), Boolean(Number(row.mfa_enabled))]));
    return {
      requireSecureSignIn: Boolean(Number(organization?.require_secure_sign_in ?? 0)),
      people: people.size,
      withSecondStep: [...people.values()].filter(Boolean).length,
    };
  }

  /** Granted in the whole organization, and with a seat in it. A role in one store reaches no further. */
  async holdsEverywhere(
    userId: string,
    organizationId: string,
    permission: string,
    query: Query = this.query,
  ): Promise<boolean> {
    const roles = await heldRoles(query, organizationId, userId);
    return roles.some(({ storeId, permissions }) => storeId === null && permissions.includes(permission));
  }

  async withSecondStep(userId: string): Promise<boolean> {
    const row = await this.from('users').select('mfa_enabled').where('id', userId).first();
    return Boolean(Number(row?.mfa_enabled ?? 0));
  }

  /** One change at a time for one organization, so that two cannot shut each other out. */
  change<T>(organizationId: string, body: (change: RulesChange) => Promise<T>): Promise<T> {
    return this.access.give({ organizationId }, (allowed) => body(this.changing(allowed, organizationId)));
  }

  private changing({ tx }: Allowed, organizationId: string): RulesChange {
    const ours = () => this.from('network_policies', tx).where('organization_id', organizationId);
    return {
      holdsEverywhere: (userId, permission) => this.holdsEverywhere(userId, organizationId, permission, tx),
      rules: () => this.rules(organizationId, tx),
      policies: () => this.policies(organizationId, tx),
      requireSecureSignIn: async (required) => {
        await this.from('organizations', tx).where('id', organizationId).update({
          require_secure_sign_in: required ? 1 : 0, updated_at: now(), version: add(col('version'), 1),
        });
      },
      add: async (policy: PolicyDraft) => {
        const id = randomUUID();
        await tx.table('network_policies', { scope: 'none' }).insert([
          { id, organization_id: organizationId, handle: id, ...columns(policy), version: 1 },
        ]);
        return id;
      },
      update: async (id, policy, version) =>
        (await ours().where('id', id).where('version', version)
          .update({ ...columns(policy), updated_at: now(), version: add(col('version'), 1) })) > 0,
      remove: async (id) => (await ours().where('id', id).delete()) > 0,
    };
  }

  async record(entry: Parameters<OrganizationSecurityRecords['record']>[0]): Promise<void> {
    const id = randomUUID();
    await this.query.table('organization_activity', { scope: 'none' }).insert([
      {
        id,
        organization_id: entry.organizationId,
        handle: id,
        created_at: new Date(),
        actor_id: entry.actorId,
        action: entry.action,
        subject: entry.subject?.slice(0, 255) ?? null,
        ip_address: entry.address,
        device_label: entry.device,
        version: 1,
      },
    ]);
  }

  async activity(organizationId: string, before: string | null, limit: number): Promise<ActivityPage> {
    const statement = this.from('organization_activity', this.query, 'a')
      .select(
        as(col('a.id'), 'id'), as(col('a.action'), 'action'), as(col('a.subject'), 'subject'),
        as(col('a.ip_address'), 'ip_address'), as(col('a.device_label'), 'device_label'),
        as(col('a.created_at'), 'created_at'), as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'), as(col('u.last_name'), 'last_name'),
      )
      .leftJoin('users', compare(col('u.id'), '=', col('a.actor_id')), 'u')
      .where('a.organization_id', organizationId)
      .orderBy('a.created_at', 'DESC')
      .orderBy('a.id', 'DESC')
      .limit(limit + 1);
    const at = before ? new Date(before) : null;
    if (at && !Number.isNaN(at.getTime())) statement.whereCondition(compare(col('a.created_at'), '<', at));
    const rows = await statement.get();
    return {
      entries: rows.slice(0, limit).map((row) => ({
        id: String(row.id),
        action: String(row.action),
        subject: row.subject ? String(row.subject) : null,
        address: row.ip_address ? String(row.ip_address) : null,
        device: row.device_label ? String(row.device_label) : null,
        at: new Date(row.created_at as Date).toISOString(),
        actor: row.email
          ? { email: String(row.email), name: fullName({ firstName: row.first_name, lastName: row.last_name }) }
          : null,
      })),
      more: rows.length > limit,
    };
  }

  async forget(organizationId: string, before: Date): Promise<void> {
    await this.from('organization_activity').where('organization_id', organizationId)
      .whereCondition(compare(col('created_at'), '<', before)).delete();
  }

  async lift(organizationId: string, write: (tx: Query) => Promise<void>): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      const required = await this.from('organizations', tx).where('id', organizationId)
        .where('require_secure_sign_in', 1).update({ require_secure_sign_in: 0, updated_at: now() });
      // Kept, and off: what they were is what the organization starts again from.
      const policies = await this.from('network_policies', tx).where('organization_id', organizationId)
        .where('enabled', 1).update({ enabled: 0, updated_at: now(), version: add(col('version'), 1) });
      if (required + policies === 0) return false;
      await write(tx);
      return true;
    });
  }
}

const columns = (policy: PolicyDraft) => ({
  name: policy.name,
  allowed_addresses: JSON.stringify(policy.addresses),
  applies_to: policy.appliesTo,
  enabled: policy.enabled ? 1 : 0,
});
