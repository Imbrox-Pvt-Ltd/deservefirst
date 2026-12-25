/**
 * Web · lib/staff-access.ts
 * Who works here, as the API answers it, and what a screen reads out of it.
 * Layer: web/lib.
 */

import { roleName } from './declared-words';

export interface RoleLabelDto {
  readonly name: string;
  /** A ready-made role, named by the catalogue instead of by its stored name. */
  readonly preset: string | null;
  /** Built in, so its name is translated. One somebody wrote is shown as written. */
  readonly system: boolean;
}

export interface StaffPersonDto {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly organizationRoles: readonly RoleLabelDto[];
  readonly stores: readonly {
    readonly id: string;
    readonly name: string;
    readonly roles: readonly RoleLabelDto[];
    readonly canChange: boolean;
  }[];
  readonly canChange: boolean;
  /** Whether a code is asked of them when they sign in. */
  readonly secondStep: boolean;
  /** Everything their roles let them do, where the reader can see it. */
  readonly permissions: readonly string[];
  /** The partners they let into a store, and whether each goes with them. */
  readonly partnersLetIn?: readonly {
    readonly partnerId: string;
    readonly partnerName: string;
    readonly storeId: string;
    readonly storeName: string;
    readonly ends: boolean;
  }[];
}

export interface GivenRoleDto extends RoleLabelDto {
  readonly id: string;
  readonly wholeOrganization: boolean;
  /** The stores where the reader may give it. */
  readonly storeIds: readonly string[];
}

export interface StaffInvitationDto {
  readonly membershipId: string;
  readonly email: string;
  readonly name: string | null;
  /** `undelivered`: the address refused the email. */
  readonly status: 'pending' | 'undelivered' | 'revoked';
  readonly roleName: string | null;
  readonly rolePreset: string | null;
  readonly roleSystem: boolean;
  readonly storeNames: readonly string[];
  readonly wholeOrganization: boolean;
  readonly invitedByName: string | null;
  readonly invitedAt: string;
}

export interface StaffOverviewDto {
  readonly people: readonly StaffPersonDto[];
  readonly invitations: readonly StaffInvitationDto[];
  readonly roles: readonly GivenRoleDto[];
  readonly stores: readonly { readonly id: string; readonly name: string }[];
}

export interface AccessChoiceDto {
  readonly roleId: string;
  readonly storeIds: readonly string[];
  readonly wholeOrganization: boolean;
  /** Stores to take away, by name: the API leaves one that is not mentioned as it is. */
  readonly leaveStoreIds?: readonly string[];
  /** What was on the screen, so that a change made meanwhile is not undone unnoticed. */
  readonly seen?: { readonly storeIds: readonly string[]; readonly wholeOrganization: boolean };
}

type HeldStore = StaffPersonDto['stores'][number];
type Offer = Pick<StaffOverviewDto, 'roles' | 'stores'>;

/** The form as it stands. A store ticked for another role stays ticked, out of sight. */
export interface AccessForm extends AccessChoiceDto {
  /** Unticked, and left with the role they have there. */
  readonly keepStoreIds: readonly string[];
}

/** The stores where the reader may give this role. */
export const storesFor = (offer: Offer, roleId: string): Offer['stores'] => {
  const role = offer.roles.find((entry) => entry.id === roleId);
  return role ? offer.stores.filter((store) => role.storeIds.includes(store.id)) : offer.stores;
};

/** What a form asks for, about somebody who has these stores already. */
export function choiceIn(offer: Offer, form: AccessForm, held: readonly HeldStore[] = []): AccessChoiceDto {
  const { roleId, wholeOrganization } = form;
  if (wholeOrganization) return { roleId, wholeOrganization, storeIds: [] };
  const shown = new Set(storesFor(offer, roleId).map((store) => store.id));
  return {
    roleId,
    wholeOrganization,
    storeIds: form.storeIds.filter((id) => shown.has(id)),
    leaveStoreIds: held
      .map((store) => store.id)
      .filter((id) => shown.has(id) && !form.storeIds.includes(id) && !form.keepStoreIds.includes(id)),
  };
}

/**
 * What the screen showed, for the API to compare. Only stores whose staff the
 * reader manages: one who may read the whole organisation is shown others too,
 * and the API refuses a question about those.
 */
export const seenBy = (
  offer: Offer,
  person: Pick<StaffPersonDto, 'stores' | 'organizationRoles'>,
): NonNullable<AccessChoiceDto['seen']> => {
  const managed = new Set(offer.stores.map((store) => store.id));
  return {
    storeIds: person.stores.map((store) => store.id).filter((id) => managed.has(id)),
    wholeOrganization: person.organizationRoles.length > 0,
  };
};

type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string;

export const roleLabel = (t: Translate, role: RoleLabelDto): string =>
  role.preset ? t(`staff.role.${role.preset}`) : roleName(t, role);

export const roleLabels = (t: Translate, roles: readonly RoleLabelDto[]): string =>
  roles.length === 0
    ? t('organization.users.noRole')
    : roles.map((role) => roleLabel(t, role)).join(' · ');

/** Whose list this is: one store's people, and those let in nowhere, who need one. */
export const peopleOf = (
  overview: Pick<StaffOverviewDto, 'people'>,
  storeId: string | null,
): readonly StaffPersonDto[] =>
  overview.people.filter(
    (person) =>
      storeId === null ||
      person.stores.length === 0 ||
      person.stores.some((store) => store.id === storeId),
  );
