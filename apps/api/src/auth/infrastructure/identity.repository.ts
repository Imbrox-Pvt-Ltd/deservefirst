/**
 * Auth · infrastructure/identity.repository.ts
 * Persistence for the identity model. Identity is the one place where NOT every
 * query is store-scoped — a user must be found before any store context exists,
 * and organizations span stores. Those tables are declared platform- and
 * organization-scoped in the manifest, so the query guard knows not to demand a
 * store predicate on them.
 *
 * Where a query IS store-scoped — memberships, role assignments — the boundary
 * is explicit and passed, because at login time there is no ambient context yet.
 * Layer: infrastructure.
 */

import type { OrganizationId, StoreId, UserId } from '@deservefirst/contracts';

import type { Allowed } from '../../core/lasting-access';
import type { QueryExecutor } from '../../core/list-engine';
import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import { Query, and, as, col, compare, isNull, or, star } from '../../core/query';
import type { IdentityRepository, SecondFactorCode, SecondFactorOutcome } from '../application';
import type {
  BusinessEntity,
  Membership,
  Organization,
  Store,
  User,
} from '../domain';
import { parseJsonArray } from './json-array';
import { spendCode } from './second-factor';
import { NO_WRONG_CODES_YET } from './wrong-codes';

interface UserRow extends Record<string, unknown> {
  id: string;
  email: string;
  email_verified_at: Date | null;
  secondary_email: string | null;
  first_name: string | null;
  last_name: string | null;
  status: string;
  mfa_enabled: number | boolean;
  provider_ref: string | null;
  password_hash: string | null;
  mfa_secret: string | null;
  recovery_code_hashes: unknown;
  locale: string | null;
  time_zone: string | null;
  created_at: Date;
}

interface StoreRow extends Record<string, unknown> {
  id: string;
  organization_id: string;
  business_entity_id: string | null;
  handle: string;
  name: string;
  type: string;
  status: string;
  default_locale: string | null;
  time_zone: string | null;
  base_currency: string | null;
  feature_previews: unknown;
  created_at: Date;
}

/** The person holds an active seat in this store. Joined to `role_assignments ra`. */
const seatIn = (storeId: StoreId) =>
  and(
    compare(col('m.user_id'), '=', col('ra.user_id')),
    compare(col('m.store_id'), '=', storeId),
    compare(col('m.status'), '=', 'active'),
    isNull(col('m.deleted_at')),
  );

export class SqlIdentityRepository implements IdentityRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
    /**
     * The Query Adapter, with NOTHING declared scoped — and that is the whole
     * design of this file rather than an omission.
     *
     * Every table here is platform- or organisation-scoped, and every read runs
     * BEFORE the reader's tenant is known: `findUserByEmail` is how a sign-in
     * attempt discovers who it is, and `membershipsFor` deliberately spans the
     * organisations a person belongs to. Declaring these organisation-scoped
     * would make the adapter demand an ambient organisation and refuse the
     * login that establishes it — the scope would have to be known before the
     * query that determines it.
     *
     * So each read says `scope: 'none'` in the source. That is a word somebody
     * has to type, which is exactly the point: B31-002 was a table left off a
     * list, silently unscoped and indistinguishable from a table that was fine.
     * Here the crossing is real, and it is written down at every site.
     */
    private readonly query: Query = new Query(executor, dialect, { storeScopedTables: [] }),
  ) {}

  /** Identity's tables are never tenant-injected — see the constructor. */
  private table<TRow extends Record<string, unknown>>(name: string, alias?: string) {
    return this.query.table<TRow>(name, { scope: 'none', ...(alias ? { alias } : {}) });
  }

  async findUserByEmail(email: string): Promise<(User & { passwordHash: string | null }) | null> {
    const row = await this.table<UserRow>('users').where('email', email).whereNull('deleted_at').first();
    return row ? { ...toUser(row), passwordHash: row.password_hash } : null;
  }

  async findUserById(id: UserId): Promise<User | null> {
    const row = await this.table<UserRow>('users').where('id', id).whereNull('deleted_at').first();
    return row ? toUser(row) : null;
  }

  async createUser(user: User, passwordHash: string): Promise<User> {
    await this.table('users').insert([
      {
        id: user.id,
        email: user.email,
        email_verified_at: user.emailVerifiedAt,
        secondary_email: user.secondaryEmail,
        first_name: user.firstName,
        last_name: user.lastName,
        status: user.status,
        mfa_enabled: user.mfaEnabled ? 1 : 0,
        provider_ref: user.providerRef,
        password_hash: passwordHash,
        locale: user.locale,
        time_zone: user.timeZone,
      },
    ]);
    return user;
  }

  /** For an account that has none. False when it has one after all, which stays. */
  async setFirstPassword({ tx }: Allowed, userId: UserId, passwordHash: string): Promise<boolean> {
    const changed = await tx.table('users', { scope: 'none' })
      .where('id', userId)
      .whereCondition(or(isNull(col('password_hash')), compare(col('password_hash'), '=', '')))
      .update({ password_hash: passwordHash });
    return changed > 0;
  }

  /** A key that is absent is left alone. */
  async updateProfile(
    userId: UserId,
    changes: { firstName?: string | null; lastName?: string | null; locale?: string },
  ): Promise<void> {
    await this.table('users')
      .where('id', userId)
      .update({
        ...(changes.firstName === undefined ? {} : { first_name: changes.firstName }),
        ...(changes.lastName === undefined ? {} : { last_name: changes.lastName }),
        ...(changes.locale === undefined ? {} : { locale: changes.locale }),
        updated_at: new Date(),
      });
  }

  /**
   * Every store this user can reach. The join is the authorisation boundary at
   * login time — a store not returned here can never be switched into.
   */
  async membershipsFor(userId: UserId): Promise<readonly (Membership & { store: Store })[]> {
    const rows = await this.table<Record<string, unknown>>('memberships', 'm')
      .select(
        as(col('m.id'), 'membership_id'),
        as(col('m.user_id'), 'user_id'),
        as(col('m.store_id'), 'store_id'),
        as(col('m.organization_id'), 'organization_id'),
        as(col('m.status'), 'membership_status'),
        as(col('m.invited_by'), 'invited_by'),
        as(col('m.created_at'), 'membership_created_at'),
        star('s'),
      )
      .join('stores', compare(col('s.id'), '=', col('m.store_id')), 's')
      .where('m.user_id', userId)
      .whereNull('m.deleted_at')
      .whereNull('s.deleted_at')
      .get();

    return rows.map((row) => ({
      id: String(row.membership_id),
      userId: String(row.user_id) as UserId,
      storeId: String(row.store_id) as StoreId,
      organizationId: String(row.organization_id) as OrganizationId,
      status: String(row.membership_status) as Membership['status'],
      invitedBy: row.invited_by ? (String(row.invited_by) as UserId) : null,
      createdAt: row.membership_created_at as Date,
      store: toStore(row as unknown as StoreRow),
    }));
  }

  /**
   * Effective permissions: the union across every role assigned to this user for
   * this store, plus any org-wide assignment (store_id NULL). Computed, never
   * stored — a cached permission set is a stale permission set.
   *
   * And none of it without an active seat in the store: a role left behind by a
   * withdrawn invitation, or written ahead of an answer, grants nothing.
   */
  async permissionsFor(userId: UserId, storeId: StoreId): Promise<readonly string[]> {
    const rows = await this.table<{ permissions: unknown }>('role_assignments', 'ra')
      .select(as(col('r.permissions'), 'permissions'))
      .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .join('stores', compare(col('s.organization_id'), '=', col('ra.organization_id')), 's')
      .join('memberships', seatIn(storeId), 'm')
      .where('s.id', storeId)
      .where('ra.user_id', userId)
      /**
       * The store's own assignments OR the organisation-wide ones, of the
       * organisation this store is IN. Without that, an administrator of one
       * company who was invited to read another had their own company's
       * permissions there.
       *
       * A NULL `store_id` means "every store in this organisation", and `= ?`
       * never matches NULL — so dropping the second half would silently strip
       * an owner of every permission the moment they picked a store.
       */
      .whereCondition(or(compare(col('ra.store_id'), '=', storeId), isNull(col('ra.store_id'))))
      .whereNull('r.deleted_at')
      .get();

    const permissions = new Set<string>();
    for (const row of rows) {
      for (const permission of parseJsonArray(row.permissions)) {
        permissions.add(permission);
      }
    }
    return [...permissions].sort();
  }

  /**
   * The operator permissions this person holds, independent of any store.
   *
   * Separate from `permissionsFor` because that one takes a store, and an
   * operator has none — platform permissions govern every store rather than
   * one, so requiring a store to see them is the wrong shape. Loading them
   * through the store path was why an operator who had not picked a store had
   * no permissions at all.
   */
  async platformPermissionsFor(userId: UserId): Promise<readonly string[]> {
    const rows = await this.table<{ permissions: unknown }>('role_assignments', 'ra')
      .select(as(col('r.permissions'), 'permissions'))
      .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .where('ra.user_id', userId)
      .where('r.category', 'platform')
      .whereNull('r.deleted_at')
      .get();

    const permissions = new Set<string>();
    for (const row of rows) {
      for (const permission of parseJsonArray(row.permissions)) permissions.add(permission);
    }
    return [...permissions].sort();
  }

  async roleKeysFor(userId: UserId, storeId: StoreId): Promise<readonly string[]> {
    const rows = await this.table<{ name: string }>('role_assignments', 'ra')
      .select(as(col('r.name'), 'name'))
      .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .join('stores', compare(col('s.organization_id'), '=', col('ra.organization_id')), 's')
      .join('memberships', seatIn(storeId), 'm')
      .where('s.id', storeId)
      .where('ra.user_id', userId)
      // Org-wide assignments count here too — same rule as `permissionsFor`.
      .whereCondition(or(compare(col('ra.store_id'), '=', storeId), isNull(col('ra.store_id'))))
      .whereNull('r.deleted_at')
      .get();
    return [...new Set(rows.map((row) => row.name))];
  }

  /** The stored hash, for the places that must re-check a current password. */
  async passwordHashFor(userId: UserId): Promise<string | null> {
    const row = await this.table<{ password_hash: string | null }>('users')
      .select('password_hash')
      .where('id', userId)
      .first();
    return row?.password_hash ?? null;
  }

  /**
   * Turns two-factor on: secret, flag, recovery codes and the code just used.
   *
   * ONE statement, because they must never disagree. Enabled with no secret
   * locks somebody out of their own account permanently — every code fails and
   * there is nothing to check against — and a secret with the flag off is a
   * credential lying around doing nothing.
   */
  async enableMfa(
    { tx }: Allowed,
    userId: UserId,
    input: { secret: string; recoveryCodeHashes: readonly string[]; usedStep: number; sessionId?: string },
  ): Promise<boolean> {
    const changed = await tx.table('users', { scope: 'none' })
      .where('id', userId)
      .whereCondition(or(isNull(col('mfa_enabled')), compare(col('mfa_enabled'), '=', 0)))
      .update({
        mfa_enabled: 1,
        mfa_secret: input.secret,
        recovery_code_hashes: JSON.stringify(input.recoveryCodeHashes),
        mfa_last_step: input.usedStep,
        ...NO_WRONG_CODES_YET,
      });
    // This session has just given a code. The person's others have not.
    if (changed > 0 && input.sessionId) {
      await tx.table('sessions', { scope: 'none' })
        .where('id', input.sessionId).where('user_id', userId).update({ second_step: 1 });
    }
    return changed > 0;
  }

  /** The code first, and a wrong one is counted: that is kept, so it is answered and not thrown. */
  async disableMfa({ tx }: Allowed, userId: UserId, given: SecondFactorCode, at: Date): Promise<SecondFactorOutcome> {
    const weighed = await spendCode(tx, userId, given, at);
    if (weighed.outcome !== 'passed') return weighed;
    await tx.table('users', { scope: 'none' })
      .where('id', userId)
      .where('mfa_enabled', 1)
      .update({
        mfa_enabled: 0,
        mfa_secret: null,
        recovery_code_hashes: JSON.stringify([]),
        mfa_last_step: null,
        ...NO_WRONG_CODES_YET,
      });
    // What was proved is gone: with a new authenticator each session proves it again.
    await tx.table('sessions', { scope: 'none' }).where('user_id', userId).update({ second_step: 0 });
    return weighed;
  }

  async replaceRecoveryCodes(
    { tx }: Allowed,
    userId: UserId,
    hashes: readonly string[],
    given: SecondFactorCode,
    at: Date,
  ): Promise<SecondFactorOutcome> {
    const weighed = await spendCode(tx, userId, given, at);
    if (weighed.outcome !== 'passed') return weighed;
    await tx.table('users', { scope: 'none' })
      .where('id', userId)
      .where('mfa_enabled', 1)
      .update({ recovery_code_hashes: JSON.stringify(hashes) });
    return weighed;
  }

  // --- provisioning ---------------------------------------------------------

  async createOrganization(organization: Organization): Promise<Organization> {
    await this.table('organizations').insert([
      {
        id: organization.id,
        name: organization.name,
        require_secure_sign_in: organization.requireSecureSignIn ? 1 : 0,
      },
    ]);
    return organization;
  }

  async createBusinessEntity(entity: BusinessEntity): Promise<BusinessEntity> {
    await this.table('business_entities').insert([
      {
        id: entity.id,
        organization_id: entity.organizationId,
        name: entity.name,
        country_code: entity.countryCode,
        company_type: entity.companyType,
        tax_registration_id: entity.taxRegistrationId,
        archived_at: entity.archivedAt,
      },
    ]);
    return entity;
  }

  /**
   * Whether a store handle is already in use, across the whole platform.
   *
   * Not scoped to the organization: a handle is the store's address, and two
   * stores answering the same URL is not something one organization's view of
   * the world can rule out.
   */
  async takenStoreHandles(handle: string): Promise<readonly string[]> {
    const rows = await this.table<{ handle: string }>('stores')
      .select('handle')
      .where('handle', handle)
      .whereNull('deleted_at')
      .get();
    return rows.map((row) => row.handle);
  }

  async createStore(store: Store): Promise<Store> {
    await this.table('stores').insert([
      {
        id: store.id,
        organization_id: store.organizationId,
        handle: store.handle,
        name: store.name,
        business_entity_id: store.businessEntityId,
        type: store.type,
        status: store.status,
        default_locale: store.defaultLocale,
        time_zone: store.timeZone,
        base_currency: store.baseCurrency,
        feature_previews: JSON.stringify(store.featurePreviews),
      },
    ]);
    return store;
  }

  async createMembership({ tx }: Allowed, membership: Membership): Promise<Membership> {
    await tx.table('memberships', { scope: 'none' }).insert([
      {
        id: membership.id,
        organization_id: membership.organizationId,
        user_id: membership.userId,
        store_id: membership.storeId,
        status: membership.status,
        invited_by: membership.invitedBy,
      },
    ]);
    return membership;
  }

  async createRole(role: {
    id: string;
    organizationId: OrganizationId;
    storeId: StoreId | null;
    category: string;
    name: string;
    description: string;
    permissions: readonly string[];
    system: boolean;
    grantsApproval: boolean;
  }): Promise<void> {
    await this.table('roles').insert([
      {
        id: role.id,
        organization_id: role.organizationId,
        store_id: role.storeId,
        category: role.category,
        name: role.name,
        description: role.description,
        permissions: JSON.stringify(role.permissions),
        system: role.system ? 1 : 0,
        grants_approval: role.grantsApproval ? 1 : 0,
      },
    ]);
  }

  async assignRole({ tx }: Allowed, assignment: {
    id: string;
    organizationId: OrganizationId;
    userId: UserId;
    roleId: string;
    storeId: StoreId | null;
  }): Promise<void> {
    await tx.table('role_assignments', { scope: 'none' }).insert([
      {
        id: assignment.id,
        organization_id: assignment.organizationId,
        user_id: assignment.userId,
        role_id: assignment.roleId,
        store_id: assignment.storeId,
      },
    ]);
  }
}

function toUser(row: UserRow): User {
  return {
    id: String(row.id) as UserId,
    email: row.email,
    emailVerifiedAt: row.email_verified_at,
    secondaryEmail: row.secondary_email,
    firstName: row.first_name,
    lastName: row.last_name,
    status: row.status as User['status'],
    mfaEnabled: Boolean(Number(row.mfa_enabled)),
    providerRef: row.provider_ref,
    locale: row.locale ?? 'en-US',
    timeZone: row.time_zone ?? 'UTC',
    createdAt: row.created_at,
  };
}

function toStore(row: StoreRow): Store {
  return {
    id: String(row.id) as StoreId,
    organizationId: String(row.organization_id) as OrganizationId,
    businessEntityId: row.business_entity_id ? (String(row.business_entity_id) as never) : null,
    handle: row.handle,
    name: row.name,
    type: row.type as Store['type'],
    status: row.status as Store['status'],
    defaultLocale: row.default_locale ?? 'en-US',
    timeZone: row.time_zone ?? 'UTC',
    baseCurrency: row.base_currency ?? 'USD',
    featurePreviews: parseJsonArray(row.feature_previews),
    createdAt: row.created_at,
  };
}
