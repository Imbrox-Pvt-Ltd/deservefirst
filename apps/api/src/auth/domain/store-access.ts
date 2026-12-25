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
 *
 * And something always has somebody: an organisation keeps an owner, and a
 * store keeps an administrator (`succession`).
 * Layer: domain (pure).
 */

import { SYSTEM_ROLES } from './permissions';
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
  /** False while the account is suspended: a seat nobody can sit in. */
  readonly canSignIn: boolean;
  /** A code is asked of them when they sign in. */
  readonly secondStep?: boolean;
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

/**
 * Whether this person may add this permission to a role of the organisation.
 *
 * A role can be held in any store, now or tomorrow, and whoever holds it gains
 * what is added there and then. So the permission has to be theirs in every
 * store, and the one they stand in proves nothing: whoever makes a store
 * administers it.
 *
 * Only an owner is asked about that store alone. They stand above the whole
 * organisation, so the strict rule would protect nobody from them, and it would
 * block honest work: an owner's own role holds nothing that belongs to a store
 * alone, files and themes among it, so one store opened by a colleague would
 * keep them from writing those into any role. An owner is somebody with the
 * built-in role in the whole organisation. Owning one store is not that, nor is
 * a role somebody gave the same name.
 */
export const mayAddToRole = (
  actor: StaffSeat,
  permission: string,
  stores: readonly StaffStore[],
  heldHere: readonly string[],
): boolean =>
  ownsOrganization(actor)
    ? heldHere.includes(permission)
    : stores.every((store) => permissionsIn(actor, store.id).has(permission));

/**
 * One answer for a store of another organisation, one that does not exist and
 * one this person does not staff: none of the three is theirs to know.
 */
export function assertManagesStores(
  actor: StaffSeat,
  stores: readonly StaffStore[],
  storeIds: readonly string[],
): void {
  if (storeIds.every((id) => stores.some((store) => store.id === id) && managesStore(actor, id))) return;
  throw new AuthRuleError(
    'storeIds',
    'You can only change access to stores whose staff you manage.',
    'staff.error.storeNotYours',
  );
}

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
  assertManagesStores(actor, stores, chosen);
  for (const storeId of chosen) {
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
 * Not oneself: a slip would lock the person out with nobody to ask. What the
 * change would leave without anybody is asked separately, in `succession`.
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

/** By a built-in role: one an organisation wrote can lose any permission tomorrow. */
const holdsBuiltIn = (role: { name: string; system: boolean }, key: 'owner' | 'store-admin'): boolean =>
  role.system && role.name === SYSTEM_ROLES.find((entry) => entry.key === key)?.name;

export const isOwnerRole = (role: { name: string; system: boolean }): boolean =>
  holdsBuiltIn(role, 'owner');

const ownsOrganization = (seat: StaffSeat): boolean =>
  seat.storeIds.length > 0 &&
  seat.roles.some((role) => role.storeId === null && isOwnerRole(role));

const administers = (seat: StaffSeat, storeId: string): boolean =>
  seat.storeIds.includes(storeId) &&
  (ownsOrganization(seat) ||
    seat.roles.some((role) => role.storeId === storeId && holdsBuiltIn(role, 'store-admin')));

/**
 * What is left when `target` stops running the organisation, or these stores.
 *
 * The last owner stays, whoever asks. A store that would lose its last
 * administrator goes to the person taking it away, if they manage the whole
 * organisation: their role covers that store already, and only the seat to enter
 * it was missing. Refusing instead would keep a former colleague in a store
 * because they opened it. Answers those stores.
 *
 * Only true when `seats` was read under the lock the change is written in. Two
 * owners removing each other are otherwise each the other's reason to go ahead.
 */
export function succession(input: {
  readonly actor: StaffSeat;
  readonly target: StaffSeat;
  readonly seats: readonly StaffSeat[];
  /** The stores the target will no longer administer. */
  readonly storeIds: readonly string[];
  readonly staysOwner: boolean;
}): readonly string[] {
  const { actor, target } = input;
  const others = input.seats.filter((seat) => seat.userId !== target.userId && seat.canSignIn);
  if (ownsOrganization(target) && !input.staysOwner && !others.some(ownsOrganization)) {
    throw new AuthRuleError(
      'userId',
      'That person is the only owner. Make somebody else an owner first.',
      'staff.error.lastOwner',
    );
  }
  const orphaned = input.storeIds.filter(
    (storeId) => administers(target, storeId) && !others.some((seat) => administers(seat, storeId)),
  );
  if (orphaned.length > 0 && !managesOrganization(actor)) {
    throw new AuthRuleError(
      'userId',
      'That person is the only administrator of a store, so their access to it cannot be taken away.',
      'staff.error.lastAdministrator',
    );
  }
  return orphaned.filter((storeId) => !actor.storeIds.includes(storeId));
}

/**
 * Ready-made roles, for the two jobs a blog has and for running one store.
 *
 * Templates, not system roles: a system role is topped up with every
 * permission of its category at boot, and an author who gained `orders.refund`
 * on the next deploy is not an author. Each becomes an ordinary role of the
 * organisation the first time it is given, and can be edited like one.
 */
export const READY_MADE_ROLES: readonly {
  readonly preset: string;
  readonly name: string;
  /** `store`: everything one store can be run with, and nothing of the organisation's own. */
  readonly permissions: readonly string[] | 'store';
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
  { preset: 'store-administrator', name: 'Store administrator', permissions: 'store' },
];

/** Given to somebody who runs one store. Kept in step with the modules; see `system-role-sync`. */
export const STORE_ADMINISTRATOR = 'store-administrator';

export const presetHandle = (preset: string): string => `preset:${preset}`;

/** The id of a ready-made role nobody in the organisation has been given yet. */
export const NOT_STORED = 'ready-made:';
export const notStoredId = (preset: string): string => `${NOT_STORED}${preset}`;

/** The template a stored role came from, unless it has since been renamed. */
export const presetOf = (handle: unknown, name: string): string | null =>
  READY_MADE_ROLES.find((role) => presetHandle(role.preset) === handle && role.name === name)
    ?.preset ?? null;
