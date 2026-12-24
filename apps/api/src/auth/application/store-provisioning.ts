/**
 * Auth · application/store-provisioning.ts
 * Making a store.
 *
 * `stores.create` has been declared since the auth module was written and
 * nothing ever called it — every store in existence came from the seed. That is
 * why the partner flow could not be finished: `recordCreatedStore` and
 * `transferStore` were both written, and a partner had no way to make the store
 * either of them talks about.
 *
 * Four things happen together here, and the order is the design. The store row,
 * the creator's membership, the partner link when a partner made it, and the
 * event that tells every other module a store now exists. Leave any one out and
 * the store is real but unreachable, or reachable but unfurnished.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import type { OrganizationId, StoreId, StoreType, UserId } from '@deservefirst/contracts';

import type { Allowed, GivesAccess, Within } from '../../core/lasting-access';
import {
  IdentityRuleError,
  assertValidStoreHandle,
  type Organization,
  type Store,
} from '../domain/identity';
import { SYSTEM_ROLES } from '../domain/permissions';
import { firstStoreLocale } from '../domain/store-profile';

/**
 * What a store can be created as.
 *
 * `client_transfer` is deliberately absent: it is a state a development store
 * ENTERS when a partner hands it over, not something anybody creates. Offering
 * it here would let somebody make a store that is permanently mid-handover.
 */
export type CreatableStoreType = Extract<StoreType, 'live' | 'development'>;

/** Writing a store and who is in it, in the transaction that found its maker still let in. */
export interface StoreRecords {
  createOrganization(organization: Organization): Promise<unknown>;
  createStore(store: Store): Promise<Store>;
  createMembership(allowed: Allowed, membership: {
    id: string;
    userId: UserId;
    storeId: StoreId;
    organizationId: OrganizationId;
    status: 'active' | 'pending' | 'revoked';
    invitedBy: UserId | null;
    createdAt: Date;
  }): Promise<unknown>;
  createRole(role: {
    id: string;
    organizationId: OrganizationId;
    storeId: StoreId | null;
    category: string;
    name: string;
    description: string;
    permissions: readonly string[];
    system: boolean;
    grantsApproval: boolean;
  }): Promise<unknown>;
  assignRole(allowed: Allowed, assignment: {
    id: string;
    organizationId: OrganizationId;
    userId: UserId;
    roleId: string;
    storeId: StoreId | null;
  }): Promise<unknown>;
}

export interface StoreProvisioningPorts {
  readonly takenStoreHandles: (handle: string) => Promise<readonly string[]>;
  readonly access: GivesAccess;
  /** The writers, bound to that transaction. */
  readonly records: (allowed: Allowed) => StoreRecords;
  /**
   * Every permission a store role may hold, read off the module registry.
   *
   * NOT the static SYSTEM_ROLES list. That is built from CORE permissions only,
   * so a store created through it had a "Store administrator" who could not
   * read the catalogue — `catalog.read` is declared by the catalog module and
   * never reached any role. This is the systemic version of a gap that has
   * previously been patched in seed data: asking the registry means a
   * permission a module adds is granted the day it exists.
   */
  readonly storePermissions?: () => readonly string[];
  /**
   * Every permission the owner of an organisation holds: what belongs to the
   * organisation itself, and everything in its stores.
   */
  readonly ownerPermissions?: () => readonly string[];
  /** Records that a partner built this one, so it is theirs without asking. */
  readonly recordPartnerStore: (allowed: Allowed, partnerId: string, storeId: StoreId) => Promise<void>;
  readonly publish: (event: { type: string; payload: Record<string, unknown> }) => Promise<void>;
  readonly now?: () => Date;
}

export class StoreProvisioningService {
  constructor(private readonly ports: StoreProvisioningPorts) {}

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  async create(input: {
    /**
     * Null for a first store: its organisation is made with it, and this person
     * owns it. One that already existed has its own owner.
     */
    organizationId: OrganizationId | null;
    /**
     * Whose organisation it is, when somebody else creates the store for them:
     * a partner's administrator. An owner without a seat could not open it.
     */
    ownerUserId?: UserId;
    createdByUserId: UserId;
    handle: string;
    name: string;
    type: CreatableStoreType;
    baseCurrency?: string;
    timeZone?: string;
    /** The language of whoever opens it, which becomes the store's first. */
    language?: string | null;
    /** Set when a partner is building it, which makes the store theirs. */
    partnerId?: string | null;
  }): Promise<Store> {
    const handle = input.handle.trim().toLowerCase();
    assertValidStoreHandle(handle);

    if (input.name.trim().length === 0) {
      throw new IdentityRuleError('name', 'is required');
    }

    // Checked before the insert so the answer is "that address is taken"
    // rather than a unique-constraint error naming a column. The handle is the
    // store's URL, so it is the first thing a merchant cares about.
    const taken = await this.ports.takenStoreHandles(handle);
    if (taken.includes(handle)) {
      throw new IdentityRuleError('handle', `"${handle}" is already taken`);
    }

    const at = this.now();
    const organizationId = input.organizationId ?? (randomUUID() as OrganizationId);
    const store: Store = {
      id: randomUUID() as StoreId,
      organizationId,
      businessEntityId: null,
      handle,
      name: input.name.trim(),
      type: input.type,
      status: 'active',
      defaultLocale: firstStoreLocale(input.language),
      timeZone: input.timeZone ?? 'UTC',
      baseCurrency: input.baseCurrency ?? 'USD',
      featurePreviews: [],
      createdAt: at,
    };

    const within: Within =
      input.organizationId === null
        ? { account: input.createdByUserId }
        : { organizationId, ...(input.partnerId ? { partnerId: input.partnerId } : {}) };
    // The whole of it or nothing, and only while its maker is still let in.
    await this.ports.access.give(within, (allowed) => this.write(allowed, store, input));

    /**
     * Emitted last, once the store is genuinely usable.
     *
     * Core seeds defaults and modules react to this. Publishing before the
     * membership exists would have subscribers running against a store its own
     * creator cannot yet open.
     */
    await this.ports.publish({
      type: 'auth.tenant.created',
      payload: {
        storeId: store.id,
        organizationId,
        type: store.type,
        createdByPartnerId: input.partnerId ?? null,
      },
    });

    return store;
  }

  private async write(
    allowed: Allowed,
    store: Store,
    input: {
      organizationId: OrganizationId | null;
      ownerUserId?: UserId;
      createdByUserId: UserId;
      partnerId?: string | null;
    },
  ): Promise<void> {
    const records = this.ports.records(allowed);
    const { organizationId } = store;
    if (input.organizationId === null) {
      await records.createOrganization({
        id: organizationId, name: store.name, requireSecureSignIn: false, createdAt: store.createdAt,
      });
    }
    await records.createStore(store);

    /**
     * The creator's membership, in the same call.
     *
     * A store nobody is a member of cannot be opened by anybody, including the
     * person who just made it — and the screen that would fix that is inside
     * the store.
     */
    const owner = input.ownerUserId ?? input.createdByUserId;
    for (const userId of new Set([owner, input.createdByUserId])) {
      await records.createMembership(allowed, {
        id: randomUUID(),
        userId,
        storeId: store.id,
        organizationId,
        status: 'active',
        invitedBy: userId === owner ? null : owner,
        createdAt: store.createdAt,
      });
    }

    /**
     * The creator's ROLE, alongside their membership.
     *
     * Membership says they may open the store; a role says what they may do
     * inside it. Without this a brand new store gave its owner zero permissions
     * — the navigation rendered almost empty, every list refused, and the only
     * screen that could have fixed it was one of the ones being refused. The
     * seeded stores had roles from the seed, so nothing caught it until a store
     * was created the way a real merchant creates one.
     */
    const administrator = SYSTEM_ROLES.find((role) => role.key === 'store-admin');
    if (administrator) {
      /**
       * Registry first, the static list as a fallback. The fallback matters for
       * tests and for any caller that has no registry — a store whose owner
       * holds only the core permissions is degraded, where one whose owner
       * holds none is unusable.
       */
      const permissions = this.ports.storePermissions?.() ?? administrator.permissions;
      const roleId = randomUUID();
      await records.createRole({
        id: roleId,
        organizationId,
        storeId: store.id,
        category: administrator.category,
        name: administrator.name,
        description: 'Created with the store, for whoever created it.',
        permissions,
        system: true,
        grantsApproval: administrator.grantsApproval,
      });
      await records.assignRole(allowed, {
        id: randomUUID(),
        organizationId,
        userId: input.createdByUserId,
        roleId,
        storeId: store.id,
      });
    }

    if (input.organizationId === null) {
      await makeOwner(
        allowed,
        { records, ownerPermissions: this.ports.ownerPermissions },
        organizationId,
        input.createdByUserId,
      );
    }

    if (input.partnerId) {
      // A store the partner built is theirs without the approval an ordinary
      // client store needs — see `linkGrantsAccess`.
      await this.ports.recordPartnerStore(allowed, input.partnerId, store.id);
    }
  }
}

/**
 * The built-in owner role, held in the whole organisation.
 *
 * The store role cannot stand in for it: creating a second store, defining a
 * content type and running the organisation belong to no store, so a store
 * role never carries them and its holder was refused in their own company.
 */
export async function makeOwner(
  allowed: Allowed,
  ports: Pick<StoreProvisioningPorts, 'ownerPermissions'> & {
    readonly records: Pick<StoreRecords, 'createRole' | 'assignRole'>;
  },
  organizationId: OrganizationId,
  userId: UserId,
): Promise<void> {
  const owner = SYSTEM_ROLES.find((role) => role.key === 'owner')!;
  const roleId = randomUUID();
  await ports.records.createRole({
    id: roleId,
    organizationId,
    storeId: null,
    category: owner.category,
    name: owner.name,
    description: 'Created with the organization, for whoever created it.',
    permissions: ports.ownerPermissions?.() ?? owner.permissions,
    system: true,
    grantsApproval: owner.grantsApproval,
  });
  await ports.records.assignRole(allowed, {
    id: randomUUID(), organizationId, userId, roleId, storeId: null,
  });
}
