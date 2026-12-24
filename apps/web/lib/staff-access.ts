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
}

type Translate = (key: string, params?: Readonly<Record<string, string | number>>) => string;

export const roleLabel = (t: Translate, role: RoleLabelDto): string =>
  role.preset ? t(`staff.role.${role.preset}`) : roleName(t, role);

export const roleLabels = (t: Translate, roles: readonly RoleLabelDto[]): string =>
  roles.length === 0
    ? t('organization.users.noRole')
    : roles.map((role) => roleLabel(t, role)).join(' · ');

/** Whose list this is: one store's people, and those let in nowhere, who need one. */
export const peopleOf = (
  overview: StaffOverviewDto,
  storeId: string | null,
): readonly StaffPersonDto[] =>
  overview.people.filter(
    (person) =>
      storeId === null ||
      person.stores.length === 0 ||
      person.stores.some((store) => store.id === storeId),
  );
