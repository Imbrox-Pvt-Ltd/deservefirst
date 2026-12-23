/**
 * Auth · domain/store-access.ts
 * Who may let whom into which store, and as what.
 *
 * A SEAT is an active membership of one store; a ROLE says what the person may
 * do, in one store or in the whole organisation. Neither works alone: a role
 * without a seat opens nothing, and that is how people who accepted an
 * invitation used to find themselves with permissions and no store.
 *
 * Three rules hold for every change here. You manage only the stores you have
 * the right to staff. You give no permission you do not hold in that same
 * store. And a role that reaches past one store, into the organisation's own
 * settings, is given only by naming the whole organisation out loud.
 * Layer: domain (pure).
 */

import { AuthRuleError } from './refusal';

const MANAGES_ORGANIZATION = 'organization.users.manage';
const READS_ORGANIZATION = 'organization.users.read';
const MANAGES_STORE = 'store.staff.manage';

export interface HeldRole {
  readonly roleId: string;
  readonly name: string;
  /** Which ready-made role this is, so a screen can say it in its own language. */
  readonly preset: string | null;
  /** Built in: its name is ours to translate, not something somebody chose. */
  readonly system: boolean;
  /** Null for a role held in the whole organisation. */
  readonly storeId: string | null;
  readonly permissions: readonly string[];
}

/** One person in one organisation. No stores: accepted, and let in nowhere. */
export interface StaffSeat {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly storeIds: readonly string[];
  readonly roles: readonly HeldRole[];
}

export interface StaffRole {
  readonly id: string;
  readonly name: string;
  readonly preset: string | null;
  readonly system: boolean;
  readonly permissions: readonly string[];
}

export interface StaffStore {
  readonly id: string;
  readonly name: string;
}

export interface AccessChoice {
  readonly roleId: string;
  readonly storeIds: readonly string[];
  /** Said explicitly, never inferred from an empty list of stores. */
  readonly wholeOrganization: boolean;
}

export interface AccessDecided {
  readonly role: StaffRole;
  readonly storeIds: readonly string[];
  readonly wholeOrganization: boolean;
}

/** What somebody can do in one store. Nothing at all without a seat somewhere. */
export function permissionsIn(seat: StaffSeat, storeId: string): ReadonlySet<string> {
  if (seat.storeIds.length === 0) return new Set();
  return new Set(
    seat.roles
      .filter(
        (role) =>
          role.storeId === null || (role.storeId === storeId && seat.storeIds.includes(storeId)),
      )
      .flatMap((role) => role.permissions),
  );
}

const holdsEverywhere = (seat: StaffSeat, permission: string): boolean =>
  seat.storeIds.length > 0 &&
  seat.roles.some((role) => role.storeId === null && role.permissions.includes(permission));

export const managesOrganization = (seat: StaffSeat): boolean =>
  holdsEverywhere(seat, MANAGES_ORGANIZATION);

export const seesOrganization = (seat: StaffSeat): boolean =>
  managesOrganization(seat) || holdsEverywhere(seat, READS_ORGANIZATION);

export function managesStore(seat: StaffSeat, storeId: string): boolean {
  if (managesOrganization(seat)) return true;
  if (!seat.storeIds.includes(storeId)) return false;
  const held = permissionsIn(seat, storeId);
  return held.has(MANAGES_STORE) || held.has(MANAGES_ORGANIZATION);
}

export const hasOrganizationRole = (seat: StaffSeat): boolean =>
  seat.roles.some((role) => role.storeId === null);

/** Whether the role reaches past a store, into what belongs to the organisation. */
export const reachesOrganization = (
  role: Pick<StaffRole, 'permissions'>,
  isOrganizationOnly: (permission: string) => boolean,
): boolean => role.permissions.some(isOrganizationOnly);

const holdsAll = (held: ReadonlySet<string>, wanted: Iterable<string>): boolean =>
  [...wanted].every((permission) => held.has(permission));

/** Whether this person could give this role in this store. */
export const mayGive = (actor: StaffSeat, role: StaffRole, storeId: string): boolean =>
  managesStore(actor, storeId) && holdsAll(permissionsIn(actor, storeId), role.permissions);

/** The choice as it will be written, or a refusal that says which part of it was wrong. */
export function decideAccess(input: {
  readonly actor: StaffSeat | undefined;
  readonly stores: readonly StaffStore[];
  readonly roles: readonly StaffRole[];
  readonly choice: AccessChoice;
  readonly isOrganizationOnly: (permission: string) => boolean;
}): AccessDecided {
  const { actor, stores, choice } = input;
  if (!actor) {
    throw new AuthRuleError('storeIds', 'You do not manage the staff here.', 'staff.error.notManager');
  }
  // From this organisation's own list, so an id from anywhere else is no role.
  // A ready-made role gets its row when it is first given. A form opened before
  // that still sends the id it had, and means the same role.
  const role = input.roles.find(
    (entry) =>
      entry.id === choice.roleId ||
      (entry.preset !== null && notStoredId(entry.preset) === choice.roleId),
  );
  if (!role) {
    throw new AuthRuleError('roleId', 'Choose what this person will be able to do.', 'staff.error.role');
  }

  const organizationWide = reachesOrganization(role, input.isOrganizationOnly);
  if (organizationWide !== choice.wholeOrganization) {
    throw organizationWide
      ? new AuthRuleError(
          'wholeOrganization',
          'That role reaches the whole organisation. Say so, or choose another role.',
          'staff.error.reachesOrganization',
          { role: role.name },
        )
      : new AuthRuleError(
          'storeIds',
          'That role works inside stores. Choose which.',
          'staff.error.stores',
        );
  }

  const chosen = organizationWide
    ? stores.map((store) => store.id)
    : [...new Set(choice.storeIds)];
  if (chosen.length === 0) {
    throw new AuthRuleError('storeIds', 'Choose at least one store.', 'staff.error.stores');
  }
  if (organizationWide && !managesOrganization(actor)) {
    throw new AuthRuleError(
      'wholeOrganization',
      'Only somebody who manages the whole organisation can give it.',
      'staff.error.organizationNotYours',
    );
  }
  for (const storeId of chosen) {
    // One answer for a store of another organisation, one that does not exist
    // and one this person does not staff: none of the three is theirs to know.
    if (!stores.some((store) => store.id === storeId) || !managesStore(actor, storeId)) {
      throw new AuthRuleError(
        'storeIds',
        'You can only give access to stores whose staff you manage.',
        'staff.error.storeNotYours',
      );
    }
    if (!holdsAll(permissionsIn(actor, storeId), role.permissions)) {
      throw new AuthRuleError(
        'roleId',
        'That role can do more than you can, so you cannot give it.',
        'staff.error.roleAboveYou',
        { role: role.name },
      );
    }
  }
  return { role, storeIds: chosen, wholeOrganization: organizationWide };
}

/**
 * Whether `actor` may change or end what `target` can do in these stores.
 *
 * Not oneself: a slip would lock the person out with nobody to ask. Because of
 * that, and because the actor manages every store named, a store or an
 * organisation can never be left without somebody who manages it.
 */
export function assertMayChange(
  actor: StaffSeat | undefined,
  target: StaffSeat,
  storeIds: readonly string[],
): void {
  if (actor && actor.userId === target.userId) {
    throw new AuthRuleError(
      'userId',
      'You cannot change your own access. Ask another administrator to do it.',
      'staff.error.self',
    );
  }
  if (!actor || !storeIds.every((storeId) => managesStore(actor, storeId))) {
    throw new AuthRuleError(
      'storeIds',
      'You can only change access to stores whose staff you manage.',
      'staff.error.storeNotYours',
    );
  }
  const above =
    (hasOrganizationRole(target) && !managesOrganization(actor)) ||
    storeIds.some(
      (storeId) => !holdsAll(permissionsIn(actor, storeId), permissionsIn(target, storeId)),
    );
  if (above) {
    throw new AuthRuleError(
      'userId',
      'That person can do more than you can, so you cannot change their access.',
      'staff.error.personAboveYou',
    );
  }
}

/**
 * Ready-made roles, for the two jobs a blog has.
 *
 * Templates, not system roles: a system role is topped up with every
 * permission of its category at boot, and an author who gained `orders.refund`
 * on the next deploy is not an author. Each becomes an ordinary role of the
 * organisation the first time it is given, and can be edited like one.
 */
export const READY_MADE_ROLES: readonly {
  readonly preset: string;
  readonly name: string;
  readonly permissions: readonly string[];
}[] = [
  {
    preset: 'blog-author',
    name: 'Blog author',
    permissions: ['store.read', 'content.read', 'content.manage', 'files.read', 'files.write'],
  },
  {
    preset: 'content-editor',
    name: 'Content editor',
    permissions: [
      'store.read',
      'content.read',
      'content.manage',
      'content.publish',
      'files.read',
      'files.write',
    ],
  },
];

export const presetHandle = (preset: string): string => `preset:${preset}`;

/** The id of a ready-made role nobody in the organisation has been given yet. */
export const NOT_STORED = 'ready-made:';
export const notStoredId = (preset: string): string => `${NOT_STORED}${preset}`;

/** The template a stored role came from, unless it has since been renamed. */
export const presetOf = (handle: unknown, name: string): string | null =>
  READY_MADE_ROLES.find((role) => presetHandle(role.preset) === handle && role.name === name)
    ?.preset ?? null;
