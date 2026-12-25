/**
 * Auth · application/staff-access-service.ts
 * Who works here, in which stores, as what: seeing it and changing it.
 *
 * The rules are in `domain/store-access.ts`. This decides nothing about who may
 * do what; it reads the people involved, asks, writes the answer, and ends the
 * sessions of whoever has just lost a store. Reading, asking and writing happen
 * under one lock, so two people acting on each other are answered in turn.
 * Layer: application.
 */

import type { OrganizationId } from '@deservefirst/contracts';

import {
  AuthRuleError,
  assertManagesStores,
  assertMayChange,
  decideAccess,
  hasOrganizationRole,
  isOwnerRole,
  managesOrganization,
  managesStore,
  mayGive,
  reachesOrganization,
  seesOrganization,
  succession,
  type AccessChoice,
  type HeldRole,
  type StaffSeat,
} from '../domain';
import type { InvitationMember, PartnerLetIn, StaffRecords, StaffStorage } from './staff-ports';

export interface StaffAccessPorts extends StaffStorage {
  isOrganizationOnly(permission: string): boolean;
  /** With the narrower permissions the broad ones include. */
  withImplied(held: readonly string[]): readonly string[];
  /** Every session of theirs, wherever it is. */
  endSessions(userId: string): Promise<number>;
  /** Only the ones that are in these stores now. */
  endStoreSessions(userId: string, storeIds: readonly string[]): Promise<number>;
  /** Out of the organisation: also a session that is in somebody else's store now opens nothing here again. */
  signOutOf(organizationId: string, userId: string, storeIds: readonly string[]): Promise<number>;
  /** Partners that lost a store with the person who let them in. */
  partnersEnded(links: readonly PartnerLetIn[]): Promise<void>;
}

/** A partner somebody let in, as whoever removes that person is told of it. */
export interface PartnerOfPerson {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly storeId: string;
  readonly storeName: string;
  /** Goes with them, because they work there too. The others stay. */
  readonly ends: boolean;
}

const ofPerson = ({ partnerId, partnerName, storeId, storeName, worksThere }: PartnerLetIn): PartnerOfPerson =>
  ({ partnerId, partnerName, storeId, storeName, ends: worksThere });

type RoleLabel = { readonly name: string; readonly preset: string | null; readonly system: boolean };

export interface StaffPerson {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly organizationRoles: readonly RoleLabel[];
  readonly stores: readonly {
    readonly id: string;
    readonly name: string;
    readonly roles: readonly RoleLabel[];
    readonly canChange: boolean;
  }[];
  /** Whether the reader may give, change or take away this person's access. */
  readonly canChange: boolean;
  /** Whether a code is asked of them when they sign in. */
  readonly secondStep: boolean;
  /** Everything their roles let them do, in the whole organisation and in the stores listed here. */
  readonly permissions: readonly string[];
  /** The partners this person let in, for a reader who may remove them. */
  readonly partnersLetIn: readonly PartnerOfPerson[];
}

export interface StaffOverview {
  readonly people: readonly StaffPerson[];
  readonly invitations: readonly (InvitationMember & { readonly storeNames: readonly string[] })[];
  /** What the reader may hand out, and where. */
  readonly roles: readonly (RoleLabel & {
    readonly id: string;
    readonly wholeOrganization: boolean;
    readonly storeIds: readonly string[];
  })[];
  readonly stores: readonly { readonly id: string; readonly name: string }[];
}

const label = ({ name, preset, system }: RoleLabel): RoleLabel => ({ name, preset, system });

const allows = (check: () => void): boolean => {
  try {
    check();
    return true;
  } catch {
    return false;
  }
};

export class StaffAccessService {
  constructor(private readonly ports: StaffAccessPorts) {}

  /**
   * What this person may see of who works here.
   *
   * Somebody who staffs one store sees the people of that store, and is not
   * told which others exist.
   */
  async overview(organizationId: OrganizationId, readerId: string): Promise<StaffOverview> {
    const records = this.ports.records(organizationId);
    const [seats, stores, roles, invitations, partners] = await Promise.all([
      records.seats(),
      records.stores(),
      records.roles(),
      records.invitations(),
      records.partnersLetIn(),
    ]);
    const reader = seats.find((seat) => seat.userId === readerId);
    if (!reader) return { people: [], invitations: [], roles: [], stores: [] };

    const all = seesOrganization(reader);
    const managed = stores.filter((store) => managesStore(reader, store.id));
    const visible = new Set((all ? stores : managed).map((store) => store.id));
    const nameOf = new Map(stores.map((store) => [store.id, store.name]));

    const give = roles.flatMap((role) => {
      const wholeOrganization = reachesOrganization(role, (key) => this.ports.isOrganizationOnly(key));
      const where = managed.filter((store) => mayGive(reader, role, store.id)).map(({ id }) => id);
      const possible = wholeOrganization
        ? managesOrganization(reader) && where.length === stores.length
        : where.length > 0;
      return possible ? [{ id: role.id, ...label(role), wholeOrganization, storeIds: where }] : [];
    });

    return {
      stores: managed,
      roles: give,
      people: seats
        .filter((seat) => all || seat.storeIds.some((id) => visible.has(id)))
        .map((seat) => ({
          userId: seat.userId,
          email: seat.email,
          name: seat.name,
          secondStep: seat.secondStep === true,
          permissions: this.ports.withImplied([...new Set(
            seat.roles
              .filter(({ storeId }) => storeId === null || visible.has(storeId))
              .flatMap(({ permissions }) => permissions),
          )]),
          organizationRoles: seat.roles.filter((role) => role.storeId === null).map(label),
          partnersLetIn: partners
            .filter((entry) => entry.confirmedBy === seat.userId && managed.some(({ id }) => id === entry.storeId))
            .map(ofPerson),
          stores: seat.storeIds
            .filter((id) => visible.has(id))
            .map((id) => ({
              id,
              name: nameOf.get(id) ?? '',
              roles: seat.roles.filter((role) => role.storeId === id).map(label),
              canChange: allows(() => {
                assertMayChange(reader, seat, [id]);
                succession({ actor: reader, target: seat, seats, storeIds: [id], staysOwner: true });
              }),
            })),
          canChange:
            managed.length > 0 &&
            allows(() => {
              assertMayChange(reader, seat, seat.storeIds);
              succession({ actor: reader, target: seat, seats, storeIds: seat.storeIds, staysOwner: false });
            }),
        })),
      invitations: invitations
        .filter((entry) => all || entry.storeIds.some((id) => visible.has(id)))
        .map((entry) => {
          // Not the ids either: they say how many other stores there are.
          const storeIds = entry.storeIds.filter((id) => visible.has(id));
          return { ...entry, storeIds, storeNames: storeIds.map((id) => nameOf.get(id) ?? '') };
        }),
    };
  }

  /**
   * Gives a colleague a role in the chosen stores, or in the whole organisation.
   *
   * In a chosen store the new role replaces the old one; other stores keep
   * theirs. A role held in the whole organisation is replaced too, since
   * leaving it would make the choice of stores mean nothing. This is also how
   * somebody who accepted an invitation and was let in nowhere gets a store.
   *
   * `leaveStoreIds` are the stores to take away in the same step, named one by
   * one: one that is merely not mentioned may have been given a minute ago by
   * somebody else.
   */
  async setAccess(input: {
    organizationId: OrganizationId;
    actorId: string;
    userId: string;
    choice: AccessChoice;
    leaveStoreIds?: readonly string[];
    /** What the person asking was looking at. Refused when it is no longer so. */
    seen?: { readonly storeIds: readonly string[]; readonly wholeOrganization: boolean };
  }): Promise<void> {
    const { lost, partners } = await this.ports.exclusively(input.organizationId, async (records) => {
      const { actor, target, seats } = await this.pair(records, input.actorId, input.userId);
      const { seen } = input;
      const stores = await records.stores();
      const asked = input.leaveStoreIds ?? [];
      // Before anything is compared: the answer would tell where else they work.
      assertManagesStores(actor, stores, [...asked, ...(seen?.storeIds ?? [])]);
      if (
        seen &&
        (seen.wholeOrganization !== hasOrganizationRole(target) ||
          seen.storeIds.some((id) => !target.storeIds.includes(id)))
      ) {
        // Ticked there and taken away since, a store would be given back unnoticed.
        throw new AuthRuleError(
          'seen',
          'Somebody else changed this access in the meantime.',
          'staff.error.changedMeanwhile',
        );
      }
      const decided = decideAccess({
        actor,
        stores,
        roles: await records.roles(),
        choice: input.choice,
        isOrganizationOnly: (key) => this.ports.isOrganizationOnly(key),
      });
      // Going from the whole organisation to some stores takes the others away.
      const replacesAll = decided.wholeOrganization || hasOrganizationRole(target);
      const leaving = target.storeIds.filter(
        (id) => asked.includes(id) && !decided.storeIds.includes(id),
      );
      const changed = [...new Set([...(replacesAll ? target.storeIds : leaving), ...decided.storeIds])];
      assertMayChange(actor, target, changed);
      const staysOwner = decided.wholeOrganization && isOwnerRole(decided.role);
      await this.takeOver(records, actor, succession({
        actor, target, seats, staysOwner, storeIds: staysOwner ? [] : changed,
      }));

      const roleId = await records.storedRoleId(decided.role);
      await records.clearRoles(target.userId, decided.wholeOrganization ? 'everywhere' : 'organization');
      await records.clearRoles(target.userId, [...decided.storeIds, ...leaving]);
      for (const storeId of decided.wholeOrganization ? [null] : decided.storeIds) {
        await records.addRole(target.userId, roleId, storeId);
      }
      await records.addSeats(
        target.userId,
        decided.storeIds.filter((id) => !target.storeIds.includes(id)),
        { status: 'active', invitedBy: input.actorId, invitationId: null },
      );
      await records.endSeats(target.userId, 'storeless');

      const ownRole = (id: string) => target.roles.some((role: HeldRole) => role.storeId === id);
      const uncovered =
        hasOrganizationRole(target) && !decided.wholeOrganization
          ? target.storeIds.filter((id) => !decided.storeIds.includes(id) && !ownRole(id))
          : [];
      const ended = [...new Set([...uncovered, ...leaving])];
      await records.endSeats(target.userId, ended);
      return { lost: ended, partners: (await this.endTheirPartners(records, target.userId, ended)).ended };
    });
    if (lost.length > 0) await this.ports.endStoreSessions(input.userId, lost);
    if (partners.length > 0) await this.ports.partnersEnded(partners);
  }

  /**
   * Whoever loses a store does not keep a way in through a partner they let in
   * and work for. Other partners they let in stay, and are named to the remover.
   */
  private async endTheirPartners(
    records: StaffRecords,
    userId: string,
    storeIds: 'everywhere' | readonly string[],
  ): Promise<{ ended: readonly PartnerLetIn[]; partners: readonly PartnerOfPerson[] }> {
    if (storeIds !== 'everywhere' && storeIds.length === 0) return { ended: [], partners: [] };
    const letIn = (await records.partnersLetIn(userId))
      .filter(({ storeId }) => storeIds === 'everywhere' || storeIds.includes(storeId));
    const ended = letIn.filter(({ worksThere }) => worksThere);
    await records.endPartners(ended.map(({ linkId }) => linkId));
    return { ended, partners: letIn.map(ofPerson) };
  }

  /** Takes one store away. The last one takes the person off the list. */
  async removeFromStore(input: {
    organizationId: OrganizationId;
    actorId: string;
    userId: string;
    storeId: string;
  }): Promise<{ sessionsEnded: number; partners: readonly PartnerOfPerson[] }> {
    const { ended, partners } = await this.ports.exclusively(input.organizationId, async (records) => {
      const { actor, target, seats } = await this.pair(records, input.actorId, input.userId);
      assertMayChange(actor, target, [input.storeId]);
      if (!target.storeIds.includes(input.storeId)) throw this.notHere();
      if (hasOrganizationRole(target)) {
        throw new AuthRuleError(
          'storeId',
          'That person holds a role in the whole organisation. Give them a store role instead.',
          'staff.error.holdsOrganization',
        );
      }
      await this.takeOver(records, actor, succession({
        actor, target, seats, staysOwner: false, storeIds: [input.storeId],
      }));
      await records.clearRoles(target.userId, [input.storeId]);
      await records.endSeats(target.userId, [input.storeId]);
      return this.endTheirPartners(
        records, target.userId, target.storeIds.length === 1 ? 'everywhere' : [input.storeId],
      );
    });
    if (ended.length > 0) await this.ports.partnersEnded(ended);
    return { sessionsEnded: await this.ports.endStoreSessions(input.userId, [input.storeId]), partners };
  }

  /** Takes every store away, and every session with them. */
  async remove(input: {
    organizationId: OrganizationId;
    actorId: string;
    userId: string;
  }): Promise<{ email: string; seatsRemoved: number; sessionsEnded: number; partners: readonly PartnerOfPerson[] }> {
    const { person: target, ended, partners } = await this.ports.exclusively(input.organizationId, async (records) => {
      const { actor, target: person, seats } = await this.pair(records, input.actorId, input.userId);
      assertMayChange(actor, person, person.storeIds);
      await this.takeOver(records, actor, succession({
        actor, target: person, seats, staysOwner: false, storeIds: person.storeIds,
      }));
      await records.clearRoles(person.userId, 'everywhere');
      await records.endSeats(person.userId, 'everywhere');
      return { person, ...(await this.endTheirPartners(records, person.userId, 'everywhere')) };
    });
    if (ended.length > 0) await this.ports.partnersEnded(ended);
    return {
      email: target.email,
      seatsRemoved: target.storeIds.length,
      sessionsEnded: await this.ports.endSessions(input.userId),
      partners,
    };
  }

  /**
   * Signs a colleague out of this organisation's stores, on every device. What
   * they may do stays. A session of theirs in another company goes on there, and
   * does not come back here.
   */
  async endSessions(input: {
    organizationId: OrganizationId;
    actorId: string;
    userId: string;
  }): Promise<{ sessionsEnded: number }> {
    const target = await this.changeable(input);
    return { sessionsEnded: await this.ports.signOutOf(input.organizationId, target.userId, target.storeIds) };
  }

  /** The address of a colleague the actor answers for: a letter to it goes nowhere else. */
  async addressOf(input: { organizationId: OrganizationId; actorId: string; userId: string }): Promise<string> {
    return (await this.changeable(input)).email;
  }

  private changeable(input: {
    organizationId: OrganizationId;
    actorId: string;
    userId: string;
  }): Promise<StaffSeat> {
    return this.ports.exclusively(input.organizationId, async (records) => {
      const { actor, target } = await this.pair(records, input.actorId, input.userId);
      assertMayChange(actor, target, target.storeIds);
      return target;
    });
  }

  /** A seat in stores that would otherwise have nobody to run them. */
  private async takeOver(records: StaffRecords, actor: StaffSeat, storeIds: readonly string[]): Promise<void> {
    await records.addSeats(actor.userId, storeIds, {
      status: 'active', invitedBy: actor.userId, invitationId: null,
    });
  }

  private async pair(
    records: StaffRecords,
    actorId: string,
    userId: string,
  ): Promise<{ actor: StaffSeat; target: StaffSeat; seats: readonly StaffSeat[] }> {
    const seats = await records.seats();
    const actor = seats.find((seat) => seat.userId === actorId);
    const target = seats.find((seat) => seat.userId === userId);
    // Unknown, and known only to somebody else, are one answer.
    if (
      !target ||
      !actor ||
      !(managesOrganization(actor) || target.storeIds.some((id) => managesStore(actor, id)))
    ) {
      throw this.notHere();
    }
    return { actor, target, seats };
  }

  private notHere(): AuthRuleError {
    return new AuthRuleError('userId', 'That person does not work here.', 'staff.error.notHere');
  }
}
