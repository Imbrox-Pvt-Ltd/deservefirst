'use client';

/**
 * Web · components/OrganizationDetails.tsx
 * The organisation: what it trades as, and what sits under it.
 *
 * The reference treats this scope as first-class — above the store, owning the
 * legal entities, the users and the store list — and `organizationPaths` has
 * contracted its URLs since the reference map was written with nothing behind
 * any of them. This is the read half.
 *
 * Read-only, and it says so. Renaming an organisation and adding a legal entity
 * are both real operations with consequences past this screen (an entity is
 * what invoices and tax registrations hang off), and a form that looked
 * editable while saving nothing is the defect these batches keep removing.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineStack,
  Link,
  Page,
  Select,
  Text,
  TextField,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  addBusinessEntity,
  inviteUser,
  renameOrganization,
  createRole,
  deleteRole,
  updateRole,
  removeMember,
  revokeInvitation,
  setBusinessEntityArchived,
} from '../app/actions/organization';

/** A role this organisation can hand out. */
export interface RoleDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly string[];
  readonly system: boolean;
  readonly memberCount: number;
}

/** An invitation, as the organisation screen reads it. */
export interface InvitationDto {
  readonly membershipId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: 'active' | 'pending' | 'revoked';
  readonly roleName: string | null;
  readonly invitedByName: string | null;
  readonly invitedAt: string;
}

export interface OrganizationEntityDto {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string | null;
  readonly hasTaxRegistrationId?: boolean;
  readonly archivedAt: string | null;
}

export interface OrganizationStoreDto {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly type: string | null;
  readonly status: string | null;
  readonly businessEntityId: string | null;
}

export interface OrganizationMemberDto {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  readonly roles: readonly string[];
  readonly storeCount: number;
}

export interface OrganizationProfileDto {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly entities: readonly OrganizationEntityDto[];
  readonly stores: readonly OrganizationStoreDto[];
  readonly memberCount: number;
}

export function OrganizationDetails({
  profile,
  members,
  canManage,
  canSeeUsers,
  canManageEntities,
  countries,
  invitations = [],
  roles = [],
  canManageUsers = false,
  currentUserId = null,
  orgRoles = [],
  grantable = [],
  holding = [],
}: {
  readonly profile: OrganizationProfileDto;
  readonly members: readonly OrganizationMemberDto[];
  readonly canManage: boolean;
  readonly canSeeUsers: boolean;
  /** Its own permission — inventing the company that invoices is a bigger act. */
  readonly canManageEntities: boolean;
  readonly countries: readonly { value: string; label: string }[];
  /** Invitations sent and not yet accepted, plus the ones withdrawn. */
  readonly invitations?: readonly InvitationDto[];
  /** What this organisation can offer an invitee — its own roles only. */
  readonly roles?: readonly { id: string; name: string }[];
  readonly canManageUsers?: boolean;
  /** Whose session this is — the one row that never offers a Remove button. */
  readonly currentUserId?: string | null;
  readonly orgRoles?: readonly RoleDto[];
  /** What a role in this organisation may carry — already filtered by the API. */
  readonly grantable?: readonly { key: string; label: string; description: string }[];
  /** What the viewer holds. They cannot grant beyond it, and the boxes say so. */
  readonly holding?: readonly string[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [adding, setAdding] = useState(false);
  const [entityName, setEntityName] = useState('');
  const [entityCountry, setEntityCountry] = useState('US');
  const [entityType, setEntityType] = useState('');
  const [entityTax, setEntityTax] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState(roles[0]?.id ?? '');
  const [invited, setInvited] = useState<string | null>(null);
  const [removed, setRemoved] = useState<string | null>(null);
  const [roleName, setRoleName] = useState('');
  const [rolePermissions, setRolePermissions] = useState<readonly string[]>([]);

  /** Which role the one form is currently editing, or null when creating. */
  const [editing, setEditing] = useState<string | null>(null);

  const startEdit = (role: RoleDto) => {
    setEditing(role.id);
    setRoleName(role.name);
    setRolePermissions(role.permissions);
  };

  const saveRole = () =>
    startTransition(async () => {
      setError(null);
      const result = editing
        ? await updateRole(profile.id, editing, {
            name: roleName,
            permissions: rolePermissions,
          })
        : await createRole(profile.id, { name: roleName, permissions: rolePermissions });
      if (!result.ok) {
        setError(result.error ?? t('organization.roles.failed'));
        return;
      }
      setEditing(null);
      setRoleName('');
      setRolePermissions([]);
      router.refresh();
    });

  const discardRole = (roleId: string) =>
    startTransition(async () => {
      setError(null);
      const result = await deleteRole(profile.id, roleId);
      if (!result.ok) {
        setError(result.error ?? t('organization.roles.failed'));
        return;
      }
      router.refresh();
    });

  const invite = () =>
    startTransition(async () => {
      setError(null);
      setInvited(null);
      const result = await inviteUser(profile.id, { email: inviteEmail, roleId: inviteRole });
      if (!result.ok) {
        setError(result.error ?? 'Could not send that invitation.');
        return;
      }
      // Naming the address is the confirmation that matters: it is the one
      // thing a merchant can mistype and would otherwise wait on for days.
      setInvited(inviteEmail);
      setInviteEmail('');
      router.refresh();
    });

  const remove = (member: OrganizationMemberDto) =>
    startTransition(async () => {
      setError(null);
      setRemoved(null);
      const result = await removeMember(profile.id, member.userId);
      if (!result.ok) {
        setError(result.error ?? t('organization.users.remove.failed'));
        return;
      }
      // Named, because "removed" without a name is the one confirmation a
      // merchant cannot check against what they meant to do.
      setRemoved(member.name ?? member.email);
      router.refresh();
    });

  const withdraw = (membershipId: string) =>
    startTransition(async () => {
      setError(null);
      const result = await revokeInvitation(profile.id, membershipId);
      if (!result.ok) {
        setError(result.error ?? 'Could not withdraw that invitation.');
        return;
      }
      router.refresh();
    });

  const rename = () =>
    startTransition(async () => {
      setError(null);
      const result = await renameOrganization(profile.id, name, profile.version);
      if (!result.ok) {
        setError(result.error ?? 'Could not rename this organisation.');
        return;
      }
      router.refresh();
    });

  return (
    <Page title="Organization" subtitle="The business these stores trade under">
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title="That did not save" onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300">
            <Text as="p" tone="subdued">
              {profile.stores.length === 1 ? '1 store' : `${profile.stores.length} stores`} ·{' '}
              {profile.memberCount === 1 ? '1 person' : `${profile.memberCount} people`}
            </Text>

            <TextField
              label="Organization name"
              value={name}
              autoComplete="off"
              disabled={!canManage || pending}
              onChange={setName}
              helpText="What staff see above every store in this organisation."
            />

            {canManage ? (
              <InlineStack gap="200">
                <Button
                  variant="primary"
                  loading={pending}
                  disabled={name.trim() === '' || name === profile.name}
                  onClick={rename}
                >
                  Save
                </Button>
              </InlineStack>
            ) : (
              <Text as="p" tone="subdued" variant="bodySm">
                Your seat can see this but not change it.
              </Text>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">
                Business entities
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                The legal companies this organisation trades as. A store belongs to one of them,
                which is what decides who invoices a customer and where tax is owed.
              </Text>
            </BlockStack>

            {profile.entities.length === 0 ? (
              <Text as="p" tone="subdued">
                No entities recorded. Stores here are not attached to a legal company yet.
              </Text>
            ) : (
              <BlockStack gap="200">
                {profile.entities.map((entity) => (
                  <InlineStack key={entity.id} gap="200" blockAlign="center" align="space-between">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span" fontWeight="medium">
                        {entity.name}
                      </Text>
                      <Text as="span" tone="subdued" variant="bodySm">
                        {[
                          entity.companyType,
                          entity.countryCode,
                          // The number itself is not served — see the repository.
                          // What a merchant needs here is confirmation that what
                          // they typed was kept.
                          entity.hasTaxRegistrationId ? 'Tax ID on file' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      {entity.archivedAt ? <Badge>Archived</Badge> : null}
                    </InlineStack>
                    {canManageEntities ? (
                      <Button
                        size="slim"
                        disabled={pending}
                        onClick={() =>
                          startTransition(async () => {
                            setError(null);
                            const result = await setBusinessEntityArchived(
                              profile.id,
                              entity.id,
                              entity.archivedAt === null,
                            );
                            if (!result.ok) setError(result.error ?? 'That did not work.');
                            else router.refresh();
                          })
                        }
                      >
                        {entity.archivedAt ? 'Restore' : 'Archive'}
                      </Button>
                    ) : null}
                  </InlineStack>
                ))}
              </BlockStack>
            )}

            {canManageEntities ? (
              adding ? (
                <BlockStack gap="300">
                  <TextField
                    label="Company name"
                    value={entityName}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityName}
                    helpText="What appears on invoices."
                  />
                  <Select
                    label="Registered in"
                    options={countries as { label: string; value: string }[]}
                    value={entityCountry}
                    disabled={pending}
                    onChange={setEntityCountry}
                  />
                  <TextField
                    label="Company type"
                    value={entityType}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityType}
                    helpText="Optional — Corporation, GmbH, Private company."
                  />
                  <TextField
                    label="Tax registration"
                    value={entityTax}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityTax}
                    helpText="Optional. A company that has not registered yet is a real state."
                  />
                  <InlineStack gap="200">
                    <Button
                      variant="primary"
                      loading={pending}
                      disabled={entityName.trim() === ''}
                      onClick={() =>
                        startTransition(async () => {
                          setError(null);
                          const result = await addBusinessEntity(profile.id, {
                            name: entityName,
                            countryCode: entityCountry,
                            companyType: entityType || undefined,
                            taxRegistrationId: entityTax || undefined,
                          });
                          if (!result.ok) {
                            setError(result.error ?? 'Could not add that company.');
                            return;
                          }
                          setAdding(false);
                          setEntityName('');
                          setEntityType('');
                          setEntityTax('');
                          router.refresh();
                        })
                      }
                    >
                      Add company
                    </Button>
                    <Button disabled={pending} onClick={() => setAdding(false)}>
                      Cancel
                    </Button>
                  </InlineStack>
                </BlockStack>
              ) : (
                <InlineStack gap="200">
                  <Button onClick={() => setAdding(true)}>Add a company</Button>
                </InlineStack>
              )
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingSm">
              Stores
            </Text>
            <BlockStack gap="200">
              {profile.stores.map((store) => {
                const entity = profile.entities.find((item) => item.id === store.businessEntityId);
                return (
                  <InlineStack key={store.id} gap="200" blockAlign="center">
                    {/*
                      * Through the entry route, like the switcher. A bare
                      * `/store/{handle}` from here is the same bug in a
                      * different place: the session stays scoped to whatever
                      * store it was on, and this store's name appears above
                      * that store's data (B17-005).
                      */}
                    <Link url={`/enter/${store.handle}`} removeUnderline>
                      <Text as="span" fontWeight="medium">
                        {store.name}
                      </Text>
                    </Link>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {store.handle}
                    </Text>
                    {store.type ? <Badge>{store.type}</Badge> : null}
                    {store.status && store.status !== 'active' ? (
                      <Badge tone="critical">{store.status}</Badge>
                    ) : null}
                    {/* Which company invoices for this store — blank is a real
                        state, and one worth showing rather than hiding. */}
                    <Text as="span" tone="subdued" variant="bodySm">
                      {entity ? entity.name : 'No entity'}
                    </Text>
                  </InlineStack>
                );
              })}
            </BlockStack>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">
                Users
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                Everyone with a seat in this organisation. Somebody with access to three stores
                is one person here, not three rows.
              </Text>
            </BlockStack>

            {removed ? (
              <Banner
                tone="success"
                title={t('organization.users.removed.title')}
                onDismiss={() => setRemoved(null)}
              >
                <Text as="p">{t('organization.users.removed.body', { name: removed })}</Text>
              </Banner>
            ) : null}

            {!canSeeUsers ? (
              <Text as="p" tone="subdued">
                Your seat cannot see who else has access.
              </Text>
            ) : members.length === 0 ? (
              <Text as="p" tone="subdued">
                Nobody holds a seat in this organisation yet.
              </Text>
            ) : (
              <BlockStack gap="200">
                {members.map((member) => (
                  <InlineStack key={member.userId} gap="200" blockAlign="center">
                    <Text as="span" fontWeight="medium">
                      {member.name ?? member.email}
                    </Text>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {member.email}
                    </Text>
                    {member.status === 'active' ? null : <Badge>{member.status}</Badge>}
                    <Text as="span" tone="subdued" variant="bodySm">
                      {member.roles.length > 0 ? member.roles.join(' · ') : 'No role'} ·{' '}
                      {member.storeCount === 1 ? '1 store' : `${member.storeCount} stores`}
                    </Text>
                    {canManageUsers && member.userId !== currentUserId ? (
                      /*
                       * Absent on your own row rather than shown and refused.
                       * The server refuses it too — this is a screen not
                       * offering an act nobody should take, not the check.
                       */
                      <Button size="slim" loading={pending} onClick={() => remove(member)}>
                        {t('organization.users.remove')}
                      </Button>
                    ) : null}
                  </InlineStack>
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">
                Invitations
              </Text>
              <Text as="p" tone="subdued" variant="bodySm">
                An invitation emails a link. Nobody gains access until they follow it — until
                then they are listed here and can be withdrawn.
              </Text>
            </BlockStack>

            {invited ? (
              <Banner tone="success" title="Invitation sent" onDismiss={() => setInvited(null)}>
                <Text as="p">{`We emailed ${invited}. They will appear as a colleague once they accept.`}</Text>
              </Banner>
            ) : null}

            {canManageUsers && roles.length > 0 ? (
              <InlineStack gap="200" blockAlign="end">
                <TextField
                  label="Email address"
                  type="email"
                  value={inviteEmail}
                  autoComplete="email"
                  disabled={pending}
                  onChange={setInviteEmail}
                />
                <Select
                  label="Can act as"
                  options={roles.map((role) => ({ label: role.name, value: role.id }))}
                  value={inviteRole}
                  disabled={pending}
                  onChange={setInviteRole}
                />
                <Button
                  loading={pending}
                  disabled={inviteEmail.trim() === '' || inviteRole === ''}
                  onClick={invite}
                >
                  Send invitation
                </Button>
              </InlineStack>
            ) : canManageUsers ? (
              <Text as="p" tone="subdued">
                {/*
                  * No roles means nothing to invite somebody TO. A Send button
                  * over an empty chooser would refuse every press.
                  */}
                This organisation has no roles to give, so there is nothing to invite somebody to
                yet.
              </Text>
            ) : (
              <Text as="p" tone="subdued">
                Your seat cannot invite people.
              </Text>
            )}

            {canManageUsers && roles.length === 1 ? (
              <Text as="p" tone="subdued" variant="bodySm">
                {/*
                  * Said out loud because it is a surprise with consequences.
                  * This install ships one organisation role and it is the owner
                  * role, so "invite a colleague" and "hand somebody the keys"
                  * are currently the same act. Custom roles are not built; a
                  * chooser with one option that quietly grants everything is the
                  * kind of thing people discover afterwards.
                  */}
                This organisation has one role, and it can manage the organisation. Until narrower
                roles exist, anyone you invite can do everything you can.
              </Text>
            ) : null}

            {invitations.length === 0 ? (
              <Text as="p" tone="subdued">
                No invitations are outstanding.
              </Text>
            ) : (
              <BlockStack gap="200">
                {invitations.map((invitation) => (
                  <InlineStack key={invitation.membershipId} gap="200" blockAlign="center">
                    <Text as="span" fontWeight="medium">
                      {invitation.name ?? invitation.email}
                    </Text>
                    <Badge tone={invitation.status === 'pending' ? 'attention' : undefined}>
                      {invitation.status === 'pending' ? 'Invited' : 'Withdrawn'}
                    </Badge>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {invitation.roleName ?? 'No role'}
                      {invitation.invitedByName ? ` · invited by ${invitation.invitedByName}` : ''}
                      {` · ${new Date(invitation.invitedAt).toLocaleDateString()}`}
                    </Text>
                    {canManageUsers && invitation.status === 'pending' ? (
                      <Button size="slim" loading={pending} onClick={() => withdraw(invitation.membershipId)}>
                        Withdraw
                      </Button>
                    ) : null}
                  </InlineStack>
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">{t('organization.roles.title')}</Text>
              <Text as="p" tone="subdued" variant="bodySm">
                {t('organization.roles.description')}
              </Text>
            </BlockStack>

            <BlockStack gap="200">
              {orgRoles.map((role) => (
                <InlineStack key={role.id} gap="200" blockAlign="center">
                  <Text as="span" fontWeight="medium">{role.name}</Text>
                  {role.system ? <Badge>{t('organization.roles.builtIn')}</Badge> : null}
                  <Text as="span" tone="subdued" variant="bodySm">
                    {t('organization.roles.summary', {
                      permissions: role.permissions.length,
                      people: role.memberCount,
                    })}
                  </Text>
                  {canManageUsers && !role.system ? (
                    <>
                      <Button
                        size="slim"
                        loading={pending}
                        onClick={() => (editing === role.id ? setEditing(null) : startEdit(role))}
                      >
                        {editing === role.id
                          ? t('organization.roles.cancelEdit')
                          : t('organization.roles.edit')}
                      </Button>
                      <Button size="slim" loading={pending} onClick={() => discardRole(role.id)}>
                        {t('organization.roles.delete')}
                      </Button>
                    </>
                  ) : null}
                </InlineStack>
              ))}
            </BlockStack>

            {canManageUsers && grantable.length > 0 ? (
              <BlockStack gap="200">
                {editing ? (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {/*
                      * One form for both, because they collect the same thing.
                      * A second create form that happened to be pre-filled is
                      * how the two drift into disagreeing about what a role is.
                      */}
                    {t('organization.roles.editing')}
                  </Text>
                ) : null}
                <TextField
                  label={t('organization.roles.name')}
                  value={roleName}
                  autoComplete="off"
                  disabled={pending}
                  onChange={setRoleName}
                />
                <Text as="p" tone="subdued" variant="bodySm">
                  {t('organization.roles.choose')}
                </Text>
                <BlockStack gap="50">
                  {grantable.map((permission) => (
                    <label key={permission.key} style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={rolePermissions.includes(permission.key)}
                        disabled={pending || !holding.includes(permission.key)}
                        onChange={(event) =>
                          setRolePermissions((current) =>
                            event.target.checked
                              ? [...current, permission.key]
                              : current.filter((key) => key !== permission.key),
                          )
                        }
                      />
                      <Text as="span" variant="bodySm">
                        {permission.label}
                        {holding.includes(permission.key)
                          ? ''
                          : ` — ${t('organization.roles.notYours')}`}
                      </Text>
                    </label>
                  ))}
                </BlockStack>
                <div>
                  <Button
                    loading={pending}
                    disabled={roleName.trim() === '' || rolePermissions.length === 0}
                    onClick={saveRole}
                  >
                    {editing ? t('organization.roles.save') : t('organization.roles.create')}
                  </Button>
                </div>
              </BlockStack>
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              What is not here yet
            </Text>
            <Text as="p" tone="subdued">
              The organisation security policy — session length, two-factor requirements, IP
              rules — is not part of this install.
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
