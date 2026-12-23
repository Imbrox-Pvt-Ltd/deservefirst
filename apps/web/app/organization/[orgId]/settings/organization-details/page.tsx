/**
 * Web · app/organization/[orgId]/settings/organization-details/page.tsx
 * The reference's own organisation URL (gap B03-003), which had no route.
 * Layer: web.
 */

import { notFound, redirect } from 'next/navigation';

import { signInUrl } from '../../../../../lib/auth-entry';
import {
  OrganizationDetails,
  type InvitationDto,
  type OrganizationMemberDto,
  type RoleDto,
  type OrganizationProfileDto,
} from '../../../../../components/OrganizationDetails';
import { ErrorState } from '../../../../../components/ErrorState';
import { apiFetch, refusal } from '../../../../../lib/api';
import { SessionUnreadable } from '../../../../../components/SessionUnreadable';
import { countryChoices } from '../../../../../lib/local-choices';
import { readSession } from '../../../../../lib/stores';

export default async function OrganizationDetailsPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;
  const store = session.stores.find((entry) => entry.id === session.storeId);

  let profile: OrganizationProfileDto;
  try {
    profile = (await apiFetch<OrganizationProfileDto>('/auth/organization')).data;
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.organization"
        title="error.load"
        resource="error.resource.organisation"
        {...refusal(error)}
      />
    );
  }

  /**
   * The id in the URL must be the one the session belongs to.
   *
   * The endpoint serves the caller's own organisation whatever the path says,
   * so without this a link carrying somebody else's id would render THIS
   * organisation under THAT heading — which reads as a leak even though no data
   * crossed.
   *
   * Outside the try on purpose: `notFound()` works by throwing, and a `catch`
   * around it swallows the 404 and renders an error page with a 200 — which is
   * exactly what happened the first time.
   */
  if (profile.id !== orgId) notFound();

  /**
   * The user list is its own permission and its own read.
   *
   * Fetched separately so a seat that may see the organisation but not its
   * people gets the rest of the screen rather than an error — the 403 is an
   * answer, not a failure.
   */
  /**
   * The country list comes from the store profile endpoint, which already ships
   * it — one list, so a company and the stores under it cannot disagree about
   * which countries exist.
   */
  const locale = session.locale ?? 'en';
  const countries = await apiFetch<{ choices: { countries: { value: string; label: string }[] } }>(
    '/auth/store-profile',
  )
    .then((response) => countryChoices(response.data.choices.countries, locale))
    .catch(() => []);

  const canSeeUsers = session.permissions.includes('organization.users.read');
  let members: OrganizationMemberDto[] = [];
  if (canSeeUsers) {
    try {
      members = (await apiFetch<OrganizationMemberDto[]>('/auth/organization/users')).data;
    } catch {
      members = [];
    }
  }

  /**
   * Invitations and the roles that may be offered, read together because the
   * chooser is useless without the list it chooses from.
   */
  let invitations: InvitationDto[] = [];
  let roles: { id: string; name: string }[] = [];
  if (canSeeUsers) {
    try {
      const response = await apiFetch<{
        invitations: InvitationDto[];
        roles: { id: string; name: string }[];
      }>('/auth/organization/invitations');
      invitations = response.data.invitations;
      roles = response.data.roles;
    } catch {
      invitations = [];
      roles = [];
    }
  }

  /**
   * Roles, what may go in one, and what this viewer holds — read together
   * because a permission chooser is useless without all three.
   */
  let orgRoles: RoleDto[] = [];
  let grantable: { key: string; label: string; description: string }[] = [];
  let holding: string[] = [];
  if (canSeeUsers) {
    try {
      const response = await apiFetch<{
        roles: RoleDto[];
        grantable: { key: string; label: string; description: string }[];
        holding: string[];
      }>('/auth/organization/roles');
      orgRoles = response.data.roles;
      grantable = response.data.grantable;
      holding = response.data.holding;
    } catch {
      orgRoles = [];
    }
  }

  return (
    <OrganizationDetails
      backTo={store ? `/store/${store.handle}/settings/general` : undefined}
      orgRoles={orgRoles}
      grantable={grantable}
      holding={holding}
      invitations={invitations}
      roles={roles}
      canManageUsers={session.permissions.includes('organization.users.manage')}
      currentUserId={session.userId}
      profile={{
        ...profile,
        // A company may be in a country this install no longer offers.
        entities: profile.entities.map((entity) => ({
          ...entity,
          countryName: countryChoices([{ value: entity.countryCode, label: entity.countryCode }], locale)[0]?.label,
        })),
      }}
      members={members}
      canManage={session.permissions.includes('organization.manage')}
      canSeeUsers={canSeeUsers}
      canManageEntities={session.permissions.includes('organization.entities.manage')}
      countries={countries}
    />
  );
}
