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
  PARTNER_ALWAYS,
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
  asItCounts,
  canTransferStore,
  clientStorePermissions,
  mayBeAPartners,
  withAdminOpen,
  type Partner,
  type PartnerAccessLevel,
  type PartnerRole,
  type PartnerStaff,
  type PartnerStoreLink,
} from '../domain/partner';
import type { Allowed, GivesAccess } from '../../core/lasting-access';
import type { ClientLink, SqlPartnerRepository } from '../infrastructure/partner.repository';

export class PartnerConflictError extends Error {
  readonly status = 409;
  constructor(
    detail: string,
    /** The catalogue key a screen says it with. */
    readonly reason?: string,
  ) {
    super(detail);
    this.name = 'PartnerConflictError';
  }
}

const answeredMeanwhile = () =>
  new PartnerConflictError(
    'Somebody changed this partner’s access a moment ago. Reload the page.', 'partner.error.changedMeanwhile',
  );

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
  /** The narrower permissions the broad ones bring along. */
  readonly withImplied?: (permissions: readonly string[]) => readonly string[];
  /** Signs these people out of one store. Their work elsewhere goes on. */
  readonly endStoreSessions?: (userIds: readonly UserId[], storeId: StoreId) => Promise<void>;
  /** Leaves this person signed in, with that store no longer open. */
  readonly closeStoreFor?: (userId: UserId, storeId: StoreId) => Promise<void>;
  /** The platform's own domain, under which every store has an address. */
  readonly storeDomain?: string;
  /**
   * Whether partners may ask for a client's store and be let in. Off unless
   * said. What was granted before there was a limit has no `confirmedAt` and
   * never begins to work by itself: the store has to approve it again.
   */
  readonly offersClientAccess?: boolean;
  /** What one person may ask, and one store be asked. Taken before a request is written, given back if it was not. */
  readonly requestLimit?: {
    take(userId: UserId, storeId: StoreId): Promise<void>;
    giveBack(userId: UserId, storeId: StoreId): Promise<void>;
  };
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
    'partner.apps.manage',
  ],
  admin: ['partner.read', 'partner.stores.request', 'partner.stores.create', 'partner.apps.manage'],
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
      throw new PartnerAccessError(`Your role at this partner cannot ${permission}.`, 'partner.error.roleCannot');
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
    // The seat is read at every request, so their way in is gone already; this closes what is open.
    for (const { link } of await this.ports.partners.linksFor(partnerId)) {
      if (!link.createdByPartner) await this.ports.endStoreSessions?.([target.userId], link.storeId);
    }
  }

  // --- the partner's side of the gate ---------------------------------------

  /** Refuses whoever has no seat here, or one whose role does not carry this. */
  async assertHolds(partnerId: PartnerId, actingUserId: UserId, permission: string): Promise<void> {
    this.assertCan(await this.seat(partnerId, actingUserId), permission);
  }

  /** What a partner may ask a store for: never what only the store's own people hold. */
  requestable(): readonly string[] {
    return this.ports.allStorePermissions().filter((key) => (this.ports.withImplied?.([key]) ?? [key]).every(mayBeAPartners));
  }

  /** One store on the partner's list, or null: a stranger's store and none at all are one answer. */
  async store(partnerId: PartnerId, actingUserId: UserId, storeId: StoreId) {
    await this.seat(partnerId, actingUserId);
    const store = await this.ports.partners.storeFor(partnerId, storeId);
    return store && { ...store, link: asItCounts(store.link) };
  }

  /** Withdraws a question, or gives up what a client allowed. They may ask again later. */
  async leaveStore(partnerId: PartnerId, actingUserId: UserId, storeId: StoreId): Promise<void> {
    const member = await this.seat(partnerId, actingUserId);
    this.assertCan(member, 'partner.stores.request');
    const link = await this.ports.partners.findLink(partnerId, storeId);
    if (!link) throw new IdentityRuleError('storeId', 'this partner has no link to that store');
    if (link.createdByPartner || link.status === 'revoked') {
      throw new PartnerConflictError('There is no access to this store to give up.');
    }
    if (!(await this.ports.partners.forgetLink(link.id, link.status))) throw answeredMeanwhile();
    // Whoever leaves goes on working elsewhere; the others learn it by signing in again.
    await this.ports.closeStoreFor?.(actingUserId, storeId);
    await this.signOutOf(partnerId, storeId);
    await this.ports.publish({ type: 'auth.partner-access.left', payload: { partnerId, storeId } });
  }

  private async signOutOf(partnerId: PartnerId, storeId: StoreId): Promise<void> {
    const staff = await this.ports.partners.staffFor(partnerId);
    await this.ports.endStoreSessions?.(staff.map(({ userId }) => userId), storeId);
  }

  async stores(partnerId: PartnerId, actingUserId: UserId) {
    await this.seat(partnerId, actingUserId);
    return (await this.ports.partners.linksFor(partnerId)).map((entry) => ({ ...entry, link: asItCounts(entry.link) }));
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
    // A whole address too: "https://shop.example.com/blog" names the same store.
    const host = input.storeHandle?.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#:]/, 1)[0];
    if (host) {
      const own = this.ports.storeDomain ? `.${this.ports.storeDomain}` : '';
      const handle = own && host.endsWith(own) ? host.slice(0, -own.length) : host;
      const id = handle.includes('.')
        ? await this.ports.partners.storeByDomain(handle)
        : (await this.ports.partners.storeByHandle(handle))?.id;
      if (!id) {
        throw new AuthRuleError('storeHandle', 'No store answers to that address.', 'partner.error.noSuchStore');
      }
      return id;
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

    const permissions = [...new Set(input.permissions ?? [])];
    const requestable = new Set(this.requestable());
    if (input.accessLevel !== 'limited' || permissions.length === 0) {
      throw new AuthRuleError('permissions', 'Choose what you need to do in the store.', 'partner.error.chooseRights');
    }
    if (permissions.some((key) => !requestable.has(key))) {
      throw new AuthRuleError('permissions', 'A store does not give this to a partner.', 'partner.error.neverGiven');
    }

    const waiting = () =>
      new PartnerConflictError('A request for that store is already waiting for the owner.', 'partner.error.asked');
    const existing = await this.ports.partners.findLink(partnerId, storeId);
    if (existing && existing.status !== 'revoked') {
      throw existing.status === 'active' && (existing.createdByPartner || existing.confirmedAt)
        ? new PartnerConflictError('This partner already has access to that store.', 'partner.error.hasAccess')
        : waiting();
    }
    // Also through another partner of theirs: that costs a name and nothing else.
    if (existing || (await this.ports.partners.refusedBy(storeId, actingUserId))) {
      // Revoked is terminal, so a fresh ask cannot reuse the old row — that is
      // exactly the resurrection the transition rule exists to prevent.
      throw new PartnerConflictError(
        'The store said no, or removed this partner. It has to let them ask again.',
        'partner.error.askedNo',
      );
    }

    const link: PartnerStoreLink = {
      id: randomUUID(),
      storeId,
      status: 'pending',
      accessLevel: input.accessLevel,
      permissions: withAdminOpen(permissions),
      createdByPartner: false,
      requestedAt: this.now(),
      decidedAt: null,
      revokedReason: null,
    };
    assertLinkValid(link);

    await this.ports.requestLimit?.take(actingUserId, storeId);
    if (!(await this.ports.partners.insertRequest(partnerId, link))) {
      await this.ports.requestLimit?.giveBack(actingUserId, storeId);
      throw waiting();
    }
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

  /** Everyone asking for, or holding, access to this store, and whether the reader works there too. */
  async partnersForStore(storeId: StoreId, readerId: UserId | null = null) {
    const entries = await this.ports.partners.linksForStore(storeId);
    const theirs = readerId === null
      ? new Set<string>()
      : await this.ports.partners.seatsAmong(readerId, entries.map(({ partnerId }) => partnerId));
    return entries.map((entry) => ({ ...entry, link: asItCounts(entry.link), readerWorksThere: theirs.has(entry.partnerId) }));
  }

  /**
   * Nobody with a seat at the partner opens a store to it. Otherwise somebody
   * could keep a way in for themselves, past the day they are removed.
   */
  private async assertNotTheirOwn(partnerId: PartnerId, userId: UserId | undefined, allowed?: Allowed): Promise<void> {
    if (userId && (await this.ports.partners.seatsAmong(userId, [partnerId], allowed)).size > 0) {
      throw new PartnerAccessError(
        'You work for this partner, so somebody else has to decide about its access.', 'partner.error.yourOwnPartner',
      );
    }
  }

  /** The store's side ended these on its own account: whoever is inside comes in again, and it is told. */
  async linksEnded(links: readonly { readonly partnerId: string; readonly storeId: string }[]): Promise<void> {
    for (const link of links) {
      const [partnerId, storeId] = [link.partnerId as PartnerId, link.storeId as StoreId];
      await this.signOutOf(partnerId, storeId);
      await this.ports.publish({
        type: 'auth.partner-access.revoked', payload: { partnerId, storeId, accessLevel: 'limited' },
      });
    }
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
    from: {
      /** From the access review, whose reader may run the company without a seat in this store. */
      readonly anySeat?: true;
      /** Who decides, with what they may do in this store themselves. */
      readonly by?: { readonly userId: UserId; readonly held: readonly string[] };
    } = {},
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
    const { anySeat, by } = from;

    const at = this.now();
    const target = decision.grant ? 'active' : 'revoked';
    assertLinkTransition(found.link.status, target);

    const accessLevel = decision.accessLevel ?? found.link.accessLevel;
    if (decision.grant && !found.link.createdByPartner) this.assertMayGive(accessLevel, decision.permissions ?? found.link.permissions, by?.held ?? []);
    const next: PartnerStoreLink = {
      ...found.link,
      status: target,
      accessLevel,
      permissions: accessLevel === 'limited' ? withAdminOpen(decision.permissions ?? found.link.permissions) : [],
      decidedAt: at,
      revokedReason: decision.grant ? null : (decision.reason?.trim() || 'Access removed by the store.'),
      confirmedAt: decision.grant ? at : null,
      confirmedBy: decision.grant ? (by?.userId ?? null) : null,
    };
    assertLinkValid(next);

    const answered = await this.ports.access.give({ storeId, ...(anySeat ? { anySeat } : {}) }, async (allowed) => {
      if (decision.grant) await this.assertNotTheirOwn(found.partnerId, by?.userId, allowed);
      return this.ports.partners.answerLink(allowed, next, found.link.status);
    });
    if (!answered) throw answeredMeanwhile();
    // Whoever is in the store now comes in again, with what is true from here on.
    if (!found.link.createdByPartner) await this.signOutOf(found.partnerId, storeId);
    await this.ports.publish({
      type: decision.grant ? 'auth.partner-access.granted' : 'auth.partner-access.revoked',
      payload: { partnerId: found.partnerId, storeId, accessLevel: next.accessLevel },
    });
    return next;
  }

  /**
   * Nobody gives what they do not hold here themselves, and some things are
   * given to no partner. "Everything" is not an answer either: it would grow
   * with each module, past what anybody looked at.
   */
  private assertMayGive(level: PartnerAccessLevel, permissions: readonly string[], held: readonly string[]): void {
    if (level !== 'limited' || permissions.length === 0) {
      throw new AuthRuleError('permissions', 'Choose what the partner may do.', 'partner.error.chooseRights');
    }
    const declared = new Set(this.requestable());
    const all = this.ports.withImplied?.(permissions) ?? permissions;
    if (permissions.some((key) => !declared.has(key))) {
      throw new AuthRuleError('permissions', 'A store does not give this to a partner.', 'partner.error.neverGiven');
    }
    // The admin itself is part of every access, and not theirs to weigh.
    const missing = all.find((key) => key !== PARTNER_ALWAYS && !held.includes(key));
    if (missing !== undefined) {
      throw new PartnerAccessError(`You cannot give "${missing}": you do not hold it here.`, 'partner.error.notYours');
    }
  }

  /** Lets a partner who was refused or removed ask again. The old record is put away; it gives nothing back. */
  async letAskAgain(storeId: StoreId, linkId: string, by: UserId): Promise<void> {
    const found = await this.ports.partners.findLinkById(linkId);
    if (!found || found.link.storeId !== storeId || found.link.status !== 'revoked') {
      throw new IdentityRuleError('linkId', 'is not a partner this store removed');
    }
    await this.assertNotTheirOwn(found.partnerId, by);
    if (!(await this.ports.partners.forgetLink(linkId, 'revoked'))) throw answeredMeanwhile();
  }

  // --- resolution, for the request context ----------------------------------

  /**
   * What this person may do in a client's store, read at every request: a
   * change by either side counts at once. Null when no seat of theirs leads in.
   */
  async partnerAccessTo(
    userId: UserId,
    storeId: StoreId,
  ): Promise<{ partnerId: PartnerId; organizationId: OrganizationId; permissions: readonly string[] } | null> {
    for (const entry of await this.ports.partners.clientLinksOf(userId, storeId)) {
      const permissions = this.opens(entry);
      if (permissions) {
        return { partnerId: entry.partnerId, organizationId: entry.store.organizationId, permissions };
      }
    }
    return null;
  }

  /** The client stores this person can enter, for the list of stores. */
  async clientStoresOf(userId: UserId): Promise<readonly ClientLink['store'][]> {
    return (await this.ports.partners.clientLinksOf(userId))
      .filter((entry) => this.opens(entry) !== null)
      .map(({ store }) => store);
  }

  private opens({ link, member }: ClientLink): readonly string[] | null {
    if (!this.ports.offersClientAccess) return null;
    return clientStorePermissions(link, member, this.requestable());
  }

  /** Every partner this user works for, for the dashboard's account picker. */
  async partnersFor(userId: UserId) {
    return this.ports.partners.partnersFor(userId);
  }
}
