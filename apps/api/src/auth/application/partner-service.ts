/**
 * Auth · application/partner-service.ts
 * The partner use cases, and the one place both gates are checked together.
 *
 * Every method here takes the acting user rather than trusting a caller to have
 * checked. The reason is that the two sides of this feature are used by
 * different people through different screens — a partner asks from the partner
 * dashboard, a merchant answers from their store's settings — and a check that
 * lives in a screen is a check that exists once per screen.
 * Layer: application.
 */

import { randomUUID } from 'node:crypto';

import {
  cleanPartnerProfile,
  EMPTY_PARTNER_PROFILE,
  partnerProfileProblem,
  type OrganizationId,
  type PartnerId,
  type PartnerProfile,
  type StoreId,
  type UserId,
} from '@deservefirst/contracts';

import { IdentityRuleError } from '../domain/identity';
import { AuthRuleError } from '../domain/refusal';
import {
  afterTransfer,
  assertCanRemoveStaff,
  assertLinkTransition,
  assertLinkValid,
  assertOwnerIsStaff,
  assertPartnerValid,
  assertStaffValid,
  canTransferStore,
  effectiveStorePermissions,
  linkGrantsAccess,
  narrowByPartnerRole,
  type Partner,
  type PartnerAccessLevel,
  type PartnerRole,
  type PartnerStaff,
  type PartnerStoreLink,
} from '../domain/partner';
import type { Allowed, GivesAccess } from '../../core/lasting-access';
import type { SqlPartnerRepository } from '../infrastructure/partner.repository';

export class PartnerConflictError extends Error {
  readonly status = 409;
  constructor(detail: string) {
    super(detail);
    this.name = 'PartnerConflictError';
  }
}

const answeredMeanwhile = () =>
  new PartnerConflictError('Somebody changed this partner’s access a moment ago. Reload the page.');

export class PartnerAccessError extends Error {
  readonly status = 403;
  constructor(
    detail: string,
    /** The catalogue key a screen says it with. */
    readonly reason?: string,
  ) {
    super(detail);
    this.name = 'PartnerAccessError';
  }
}

function assertProfileValid(profile: PartnerProfile): void {
  const problem = partnerProfileProblem(profile);
  if (problem) throw new AuthRuleError(problem.field, problem.detail, problem.reason, problem.params);
}

export interface PartnerServicePorts {
  readonly partners: SqlPartnerRepository;
  readonly access: GivesAccess;
  readonly publish: (event: { type: string; payload: Record<string, unknown> }) => Promise<void>;
  /**
   * Every store permission the installed modules declare.
   *
   * Injected rather than listed here because `full` access means "everything
   * this store has", and a list written down in the auth module would silently
   * withhold each new permission a module adds — the merchant would have granted
   * full access and the partner would quietly not have it.
   */
  readonly allStorePermissions: () => readonly string[];
  /** Makes an organisation, and this person its owner, in the given transaction. */
  readonly foundOrganization: (
    allowed: Allowed,
    input: { name: string; ownerUserId: UserId },
  ) => Promise<OrganizationId>;
  /** Takes every seat, role and session somebody has in an organisation. */
  readonly leaveOrganization: (input: {
    organizationId: OrganizationId;
    actorId: UserId;
    userId: UserId;
  }) => Promise<void>;
  readonly now?: () => Date;
  /**
   * Whether partners may ask for a client's store and be let in. Off unless
   * said: nothing limits what an owner hands out yet, and no request reads what
   * was granted, so an approval would promise a way in that does not exist.
   * Access granted before this works must never begin to work by itself when it
   * is built: the store's owner has to confirm it anew.
   */
  readonly offersClientAccess?: boolean;
  /** Whether a store can be handed to a client. Off: nobody is asked who the client is. */
  readonly offersHandover?: boolean;
}

/**
 * What each partner role may do INSIDE THE PARTNER — its own account, staff and
 * client list. Not to be confused with what they may do inside a client's store,
 * which is a different namespace entirely; see `narrowByPartnerRole`.
 */
const ROLE_GRANTS: Record<PartnerRole, readonly string[]> = {
  owner: [
    'partner.read',
    'partner.manage',
    'partner.staff.manage',
    'partner.stores.request',
    'partner.stores.create',
  ],
  admin: ['partner.read', 'partner.stores.request', 'partner.stores.create'],
  member: ['partner.read'],
};

export class PartnerService {
  constructor(private readonly ports: PartnerServicePorts) {}

  private now(): Date {
    return this.ports.now?.() ?? new Date();
  }

  /** The acting user's seat at this partner, or a 403. */
  private async seat(partnerId: PartnerId, userId: UserId): Promise<PartnerStaff> {
    const staff = await this.ports.partners.staffFor(partnerId);
    const member = staff.find((entry) => entry.userId === userId && entry.status === 'active');
    if (!member) {
      // Deliberately the same message whether the partner does not exist or the
      // caller simply is not on it: distinguishing them tells a stranger which
      // partner ids are real.
      throw new PartnerAccessError('You do not have access to this partner.');
    }
    return member;
  }

  private assertClientAccessOffered(): void {
    if (this.ports.offersClientAccess) return;
    throw new PartnerAccessError(
      'Partner access to a client’s store is not available yet.',
      'partner.error.accessNotOffered',
    );
  }

  private assertCan(member: PartnerStaff, permission: string): void {
    if (!ROLE_GRANTS[member.role].includes(permission)) {
      throw new PartnerAccessError(`Your role at this partner cannot ${permission}.`);
    }
  }

  async create(input: {
    ownerUserId: UserId;
    name: string;
    payoutCurrency?: string | null;
    websiteUrl?: string | null;
    /** As it was sent; checked here. */
    profile?: Readonly<Record<string, unknown>>;
    /** Whether this person ticked the agreement. When is ours to say. */
    agreed?: boolean;
  }): Promise<Partner> {
    const partner: Partner = {
      id: randomUUID() as PartnerId,
      ownerUserId: input.ownerUserId,
      name: input.name.trim(),
      status: 'active',
      payoutCurrency: input.payoutCurrency ?? null,
      websiteUrl: input.websiteUrl ?? null,
      version: 1,
    };
    assertPartnerValid(partner);
    const profile = { ...EMPTY_PARTNER_PROFILE, ...cleanPartnerProfile(input.profile ?? {}) };
    assertProfileValid(profile);

    await this.ports.partners.insert(partner, profile, input.agreed === true ? this.now() : null);
    // The owner's seat is created in the same call, never left to a later step:
    // a partner whose owner is not staff is a partner nobody can administer.
    await this.ports.partners.insertStaff(partner.id, {
      id: randomUUID(),
      userId: input.ownerUserId,
      role: 'owner',
      status: 'active',
    });

    await this.ports.publish({
      type: 'auth.partner.created',
      payload: { partnerId: partner.id, name: partner.name },
    });
    return partner;
  }

  async get(partnerId: PartnerId, actingUserId: UserId): Promise<Partner> {
    await this.seat(partnerId, actingUserId);
    const partner = await this.ports.partners.findById(partnerId);
    if (!partner) throw new PartnerAccessError('You do not have access to this partner.');
    return partner;
  }

  /**
   * What the organization says about itself, for a seat that may change its
   * settings. Any other seat gets null: it is somebody's address and telephone.
   */
  async profile(
    partnerId: PartnerId,
    actingUserId: UserId,
  ): Promise<{ profile: PartnerProfile; agreedAt: Date | null } | null> {
    const member = await this.seat(partnerId, actingUserId);
    if (!ROLE_GRANTS[member.role].includes('partner.manage')) return null;
    return this.ports.partners.profileOf(partnerId);
  }

  /**
   * Where a store this person builds for the partner belongs, and who owns it.
   *
   * The partner's own organisation, never the one the person is looking at: that
   * may be their employer's, and holding a partner seat says nothing about what
   * they may do there. Only a seat that may create stores gets an answer.
   */
  async homeForNewStore(
    partnerId: PartnerId,
    actingUserId: UserId,
  ): Promise<{ organizationId: OrganizationId; ownerUserId: UserId }> {
    const member = await this.seat(partnerId, actingUserId);
    if (!ROLE_GRANTS[member.role].includes('partner.stores.create')) {
      throw new PartnerAccessError(
        'Only an owner or administrator of this partner can create a store.',
        'partner.error.createStore',
      );
    }
    const partner = await this.ports.partners.findById(partnerId);
    if (partner?.status !== 'active') {
      throw new PartnerAccessError(
        'This partner account is not active, so it cannot create stores.',
        'partner.error.notActive',
      );
    }
    const { name, ownerUserId } = partner;
    const organizationId = await this.ports.access.give(
      { account: actingUserId, partnerId },
      (allowed) =>
        this.ports.partners.ensureOrganization(allowed, partnerId, () =>
          this.ports.foundOrganization(allowed, { name, ownerUserId }),
        ),
    );
    return { organizationId, ownerUserId };
  }

  async update(
    partnerId: PartnerId,
    actingUserId: UserId,
    changes: {
      name?: string;
      payoutCurrency?: string | null;
      websiteUrl?: string | null;
      profile?: Readonly<Record<string, unknown>>;
      version: number;
    },
  ): Promise<Partner> {
    const member = await this.seat(partnerId, actingUserId);
    this.assertCan(member, 'partner.manage');

    const current = await this.ports.partners.findById(partnerId);
    if (!current) throw new PartnerAccessError('You do not have access to this partner.');

    const next: Partner = {
      ...current,
      name: changes.name?.trim() ?? current.name,
      payoutCurrency:
        changes.payoutCurrency === undefined ? current.payoutCurrency : changes.payoutCurrency,
      websiteUrl: changes.websiteUrl === undefined ? current.websiteUrl : changes.websiteUrl,
      version: changes.version,
    };
    assertPartnerValid(next);

    const profile = cleanPartnerProfile(changes.profile ?? {});
    if (Object.keys(profile).length > 0) {
      const kept = await this.ports.partners.profileOf(partnerId);
      // Together with what is kept: a region is right or wrong by its country.
      assertProfileValid({ ...(kept?.profile ?? EMPTY_PARTNER_PROFILE), ...profile });
    }

    if (!(await this.ports.partners.update(next, profile))) {
      throw new PartnerConflictError('This partner changed since you loaded it. Reload and retry.');
    }
    return { ...next, version: next.version + 1 };
  }

  // --- staff -----------------------------------------------------------------

  async staff(partnerId: PartnerId, actingUserId: UserId): Promise<readonly PartnerStaff[]> {
    await this.seat(partnerId, actingUserId);
    return this.ports.partners.staffFor(partnerId);
  }

  async inviteStaff(
    partnerId: PartnerId,
    actingUserId: UserId,
    input: { userId: UserId; role: PartnerRole },
  ): Promise<PartnerStaff> {
    const member = await this.seat(partnerId, actingUserId);
    this.assertCan(member, 'partner.staff.manage');
    if (input.role === 'owner') {
      throw new IdentityRuleError('role', 'ownership is transferred, not invited');
    }

    const invited: PartnerStaff = {
      id: randomUUID(),
      userId: input.userId,
      role: input.role,
      status: 'invited',
    };

    const existing = await this.ports.partners.staffFor(partnerId);
    assertStaffValid([...existing, invited]);
    await this.ports.partners.insertStaff(partnerId, invited);
    return invited;
  }

  async removeStaff(partnerId: PartnerId, actingUserId: UserId, staffId: string): Promise<void> {
    const member = await this.seat(partnerId, actingUserId);
    this.assertCan(member, 'partner.staff.manage');

    const partner = await this.ports.partners.findById(partnerId);
    if (!partner) throw new PartnerAccessError('You do not have access to this partner.');

    const target = (await this.ports.partners.staffFor(partnerId)).find((entry) => entry.id === staffId);
    if (!target) throw new IdentityRuleError('staffId', 'is not a member of this partner');

    assertCanRemoveStaff(partner, target);
    // The stores first: if this fails they are still on the team, and removing
    // them again finishes it. The other way round leaves the way in open.
    const organizationId = await this.ports.partners.organizationOf(partnerId);
    if (organizationId) {
      await this.ports.leaveOrganization({ organizationId, actorId: actingUserId, userId: target.userId });
    }
    await this.ports.partners.saveStaff({ ...target, status: 'removed' });
  }

  // --- the partner's side of the gate ---------------------------------------

  async stores(partnerId: PartnerId, actingUserId: UserId) {
    await this.seat(partnerId, actingUserId);
    return this.ports.partners.linksFor(partnerId);
  }

  /**
   * The store an identifier names.
   *
   * Accepts either, prefers the handle, and refuses to guess: an identifier
   * that resolves to nothing is a plain "no such store" rather than a request
   * filed against something arbitrary.
   *
   * The message deliberately does NOT distinguish "no such handle" from
   * "handle exists but something else is wrong" — a partner probing handles
   * learns only what they could learn by visiting the storefront.
   */
  private async resolveStore(input: {
    storeId?: StoreId;
    storeHandle?: string;
  }): Promise<StoreId> {
    const handle = input.storeHandle?.trim().toLowerCase();
    if (handle) {
      const store = await this.ports.partners.storeByHandle(handle);
      if (!store) {
        throw new IdentityRuleError('storeHandle', 'no store answers to that address');
      }
      return store.id;
    }

    if (input.storeId) return input.storeId;

    throw new IdentityRuleError('storeHandle', 'a store handle or id is required');
  }

  /**
   * Asks a merchant for access. Creates a request, never a grant.
   *
   * The requested access level is recorded but not honoured until the owner
   * decides — a partner asking for `full` gets `full` only if the merchant says
   * so, and the merchant may answer with something narrower.
   */
  async requestStoreAccess(
    partnerId: PartnerId,
    actingUserId: UserId,
    input: {
      /** The internal id, when the caller already has one. */
      storeId?: StoreId;
      /** The store's public address — what a merchant would actually tell you. */
      storeHandle?: string;
      accessLevel: PartnerAccessLevel;
      permissions?: readonly string[];
    },
  ): Promise<PartnerStoreLink> {
    const member = await this.seat(partnerId, actingUserId);
    this.assertCan(member, 'partner.stores.request');
    this.assertClientAccessOffered();

    /**
     * A handle OR an id, resolved here rather than trusted from the client.
     *
     * Requiring the internal UUID meant a partner had to ask a merchant to go
     * and find a value no merchant thinks of as their store's name, and paste
     * it accurately (gap B03-004). A handle is the address their shop already
     * answers on, so it is both public and the thing they would say out loud.
     *
     * Resolution is server-side because that is the only side that can be
     * trusted to do it — a client mapping handle to id would be a client
     * choosing which store the request lands on.
     */
    const storeId = await this.resolveStore(input);

    const existing = await this.ports.partners.findLink(partnerId, storeId);
    if (existing && existing.status !== 'revoked') {
      throw new PartnerConflictError(
        existing.status === 'active'
          ? 'This partner already has access to that store.'
          : 'A request for that store is already waiting for the owner.',
      );
    }
    if (existing) {
      // Revoked is terminal, so a fresh ask cannot reuse the old row — that is
      // exactly the resurrection the transition rule exists to prevent.
      throw new PartnerConflictError(
        'The owner removed this partner from that store. They must re-invite the partner.',
      );
    }

    const link: PartnerStoreLink = {
      id: randomUUID(),
      storeId,
      status: 'pending',
      accessLevel: input.accessLevel,
      permissions: input.accessLevel === 'limited' ? [...(input.permissions ?? [])] : [],
      createdByPartner: false,
      requestedAt: this.now(),
      decidedAt: null,
      revokedReason: null,
    };
    assertLinkValid(link);

    await this.ports.partners.insertRequest(partnerId, link);
    await this.ports.publish({
      type: 'auth.partner-access.requested',
      payload: { partnerId, storeId, accessLevel: input.accessLevel },
    });
    return link;
  }

  /**
   * Records a store the partner created. Access is theirs by construction.
   *
   * Called by store creation, not exposed on its own: a partner that could
   * declare "I made this one" about an arbitrary store would have found a way
   * around the approval it exists to require.
   */
  async recordCreatedStore(allowed: Allowed, partnerId: PartnerId, storeId: StoreId): Promise<PartnerStoreLink> {
    const at = this.now();
    const link: PartnerStoreLink = {
      id: randomUUID(),
      storeId,
      status: 'active',
      accessLevel: 'full',
      permissions: [],
      createdByPartner: true,
      requestedAt: at,
      decidedAt: at,
      revokedReason: null,
    };
    assertLinkValid(link);
    await this.ports.partners.insertGranted(allowed, partnerId, link);
    return link;
  }

  async transferStore(
    partnerId: PartnerId,
    actingUserId: UserId,
    storeId: StoreId,
  ): Promise<PartnerStoreLink> {
    const member = await this.seat(partnerId, actingUserId);

    if (!this.ports.offersHandover) {
      throw new PartnerAccessError(
        'Handing a store to a client is not available yet.',
        'partner.error.handoverNotOffered',
      );
    }

    const link = await this.ports.partners.findLink(partnerId, storeId);
    if (!link) throw new IdentityRuleError('storeId', 'this partner has no link to that store');

    const verdict = canTransferStore(link, member);
    if (!verdict.ok) throw new PartnerAccessError(verdict.reason);

    const next = afterTransfer(link, this.now());
    if (!(await this.ports.partners.handOverLink(next, link.status))) throw answeredMeanwhile();
    await this.ports.publish({
      type: 'auth.store.transferred',
      payload: { partnerId, storeId },
    });
    return next;
  }

  // --- the merchant's side of the gate --------------------------------------

  /** Everyone asking for, or holding, access to this store. */
  async partnersForStore(storeId: StoreId) {
    return this.ports.partners.linksForStore(storeId);
  }

  /**
   * The store owner answers. This is the only path that turns a request into
   * access, and it takes the level from the OWNER's decision rather than the
   * partner's request.
   */
  async decideStoreAccess(
    storeId: StoreId,
    linkId: string,
    decision: { grant: boolean; accessLevel?: PartnerAccessLevel; permissions?: readonly string[]; reason?: string },
    /** From the access review, whose reader may run the company without a seat in this store. */
    from: { readonly anySeat?: true } = {},
  ): Promise<PartnerStoreLink> {
    const found = await this.ports.partners.findLinkById(linkId);
    if (!found) throw new IdentityRuleError('linkId', 'is not a partner request for this store');
    // Checked rather than assumed: the link id arrives from a URL, and a store's
    // staff must not be able to answer another store's request by guessing one.
    if (found.link.storeId !== storeId) {
      throw new IdentityRuleError('linkId', 'is not a partner request for this store');
    }

    // Taking access away always works, whatever became of offering it.
    if (decision.grant) this.assertClientAccessOffered();

    const at = this.now();
    const target = decision.grant ? 'active' : 'revoked';
    assertLinkTransition(found.link.status, target);

    const accessLevel = decision.accessLevel ?? found.link.accessLevel;
    const next: PartnerStoreLink = {
      ...found.link,
      status: target,
      accessLevel,
      permissions: accessLevel === 'limited' ? [...(decision.permissions ?? found.link.permissions)] : [],
      decidedAt: at,
      revokedReason: decision.grant ? null : (decision.reason?.trim() || 'Access removed by the store.'),
    };
    assertLinkValid(next);

    const answered = await this.ports.access.give({ storeId, ...from }, (allowed) =>
      this.ports.partners.answerLink(allowed, next, found.link.status),
    );
    if (!answered) throw answeredMeanwhile();
    await this.ports.publish({
      type: decision.grant ? 'auth.partner-access.granted' : 'auth.partner-access.revoked',
      payload: { partnerId: found.partnerId, storeId, accessLevel: next.accessLevel },
    });
    return next;
  }

  // --- resolution, for the request context ----------------------------------

  /**
   * What this user may do in this store AS partner staff, or null if they are
   * not acting as a partner here at all.
   *
   * Returns null rather than an empty list for "not a partner", because the two
   * mean different things to a caller: no partner standing falls through to
   * ordinary membership, whereas partner standing with nothing granted is a
   * refusal that must not fall through to anything.
   */
  async partnerAccessTo(
    userId: UserId,
    storeId: StoreId,
  ): Promise<{ partnerId: PartnerId; permissions: readonly string[] } | null> {
    const partners = await this.ports.partners.partnersFor(userId);

    for (const { partner, member } of partners) {
      if (partner.status !== 'active') continue;

      const link = await this.ports.partners.findLink(partner.id, storeId);
      if (!link || !linkGrantsAccess(link)) continue;

      // The store's permissions, narrowed by the partner's own role, then
      // capped by what the merchant actually granted. Both gates, in that order.
      const roleCeiling = narrowByPartnerRole(member.role, this.ports.allStorePermissions());

      return {
        partnerId: partner.id,
        permissions: effectiveStorePermissions(link, member, roleCeiling),
      };
    }

    return null;
  }

  /** Every partner this user works for, for the dashboard's account picker. */
  async partnersFor(userId: UserId) {
    return this.ports.partners.partnersFor(userId);
  }
}
