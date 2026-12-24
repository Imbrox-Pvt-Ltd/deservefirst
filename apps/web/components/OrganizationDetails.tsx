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
  enumLabel,
  InlineStack,
  Link,
  Modal,
  Page,
  Select,
  Text,
  TextField,
  useLocale,
  useTranslate,
} from '@deservefirst/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  addBusinessEntity,
  renameOrganization,
  createRole,
  deleteRole,
  updateRole,
  setBusinessEntityArchived,
} from '../app/actions/organization';
import { roleLabel, type StaffOverviewDto } from '../lib/staff-access';
import { StaffAccess } from './staff/StaffAccess';
import { StoreTime } from './StoreTime';
import { permissionLabel } from '../lib/declared-words';
import { useUnsavedChanges } from './platform/UnsavedGuard';
import { useFormWork } from './platform/use-form-work';
import { useRefusalFocus } from './use-refusal-focus';

/** A role this organisation can hand out. */
export interface RoleDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly string[];
  readonly system: boolean;
  readonly memberCount: number;
  /** The ready-made role it came from. */
  readonly preset?: string | null;
}

export interface OrganizationEntityDto {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  /** In the reader's language, worked out on the server. */
  readonly countryName?: string;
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
  staff,
  canManage,
  canManageEntities,
  countries,
  canManageUsers = false,
  currentUserId,
  locale,
  orgRoles = [],
  grantable = [],
  holding = [],
  backTo,
}: {
  readonly profile: OrganizationProfileDto;
  /** Null for somebody who may not see who works here. */
  readonly staff: StaffOverviewDto | null;
  readonly canManage: boolean;
  /** Its own permission — inventing the company that invoices is a bigger act. */
  readonly canManageEntities: boolean;
  readonly countries: readonly { value: string; label: string }[];
  readonly canManageUsers?: boolean;
  /** Whose session this is: nobody changes their own access. */
  readonly currentUserId: string;
  readonly locale: string;
  readonly orgRoles?: readonly RoleDto[];
  /** What a role in this organisation may carry — already filtered by the API. */
  readonly grantable?: readonly { key: string; label: string; description: string }[];
  /** What the viewer holds. They cannot grant beyond it, and the boxes say so. */
  readonly holding?: readonly string[];
  /** The settings this screen was opened from; it stands outside every store. */
  readonly backTo?: string;
}) {
  const t = useTranslate();
  const readerLocale = useLocale();
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [adding, setAdding] = useState(false);
  const [entityName, setEntityName] = useState('');
  const [entityCountry, setEntityCountry] = useState('US');
  const [entityType, setEntityType] = useState('');
  const [entityTax, setEntityTax] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useFormWork(setError);
  const reason = useRefusalFocus(error, pending);
  const [roleName, setRoleName] = useState('');
  const [rolePermissions, setRolePermissions] = useState<readonly string[]>([]);

  /** Which role the one form is currently editing, or null when creating. */
  const [editing, setEditing] = useState<string | null>(null);
  /** The role somebody asked to delete and has not confirmed. */
  const [deleting, setDeleting] = useState<RoleDto | null>(null);

  const edited = orgRoles.find((role) => role.id === editing);
  useUnsavedChanges(
    name !== profile.name ||
      (adding && [entityName, entityType, entityTax].some((typed) => typed !== '')) ||
      roleName !== (edited?.name ?? '') ||
      [...rolePermissions].sort().join() !== [...(edited?.permissions ?? [])].sort().join(),
  );

  /**
   * Permissions of the role being edited that have no checkbox, because their
   * module is switched off. The server keeps them; the person is told.
   */
  const hidden = (edited?.permissions ?? []).filter(
    (key) => !grantable.some((permission) => permission.key === key),
  ).length;
  // In the order of the words being read, not of the English ones.
  const offered = [...grantable].sort((a, b) =>
    permissionLabel(t, a).localeCompare(permissionLabel(t, b), readerLocale),
  );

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
      // A refusal is said on the page, which has the reason's place.
      setDeleting(null);
      const result = await deleteRole(profile.id, roleId);
      if (!result.ok) {
        setError(result.error ?? t('organization.roles.failed'));
        return;
      }
      router.refresh();
    });

  const rename = () =>
    startTransition(async () => {
      setError(null);
      const result = await renameOrganization(profile.id, name, profile.version);
      if (!result.ok) {
        setError(result.error ?? t('organization.rename.failed'));
        return;
      }
      router.refresh();
    });

  return (
    <Page
      title={t('organization.title')}
      subtitle={t('organization.subtitle')}
      backAction={backTo ? { content: t('nav.store.settings'), url: backTo } : undefined}
    >
      <BlockStack gap="400">
        {error ? (
          <div ref={reason} tabIndex={-1} style={{ outline: 'none' }}>
            <Banner tone="critical" title={t('organization.error.title')} onDismiss={() => setError(null)}>
              <Text as="p">{error}</Text>
            </Banner>
          </div>
        ) : null}

        <Card>
          <BlockStack form gap="300">
            <Text as="p" tone="subdued">
              {profile.stores.length === 1
                ? t('organization.counts.stores.one')
                : t('organization.counts.stores.many', { count: profile.stores.length })}{' '}
              ·{' '}
              {profile.memberCount === 1
                ? t('organization.counts.people.one')
                : t('organization.counts.people.many', { count: profile.memberCount })}
            </Text>

            <TextField
              label={t('organization.name')}
              value={name}
              autoComplete="off"
              disabled={!canManage || pending}
              onChange={setName}
              helpText={t('organization.name.help')}
            />

            {canManage ? (
              <InlineStack gap="200">
                <Button
                  submit
                  variant="primary"
                  loading={pending}
                  disabled={name.trim() === '' || name === profile.name}
                  onClick={rename}
                >{t('organization.save')}</Button>
              </InlineStack>
            ) : (
              <Text as="p" tone="subdued" variant="bodySm">
                {t('organization.readOnly')}
              </Text>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">{t('organization.entities.title')}</Text>
              <Text as="p" tone="subdued" variant="bodySm">
                {t('organization.entities.description')}
              </Text>
            </BlockStack>

            {profile.entities.length === 0 ? (
              <Text as="p" tone="subdued">
                {t('organization.entities.empty')}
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
                          entity.countryName ?? entity.countryCode,
                          // The number itself is not served — see the repository.
                          // What a merchant needs here is confirmation that what
                          // they typed was kept.
                          entity.hasTaxRegistrationId ? t('organization.entities.taxOnFile') : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      {entity.archivedAt ? <Badge>{t('organization.entities.archived')}</Badge> : null}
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
                            if (!result.ok) setError(result.error ?? t('organization.failed'));
                            else router.refresh();
                          })
                        }
                      >
                        {entity.archivedAt
                          ? t('organization.entities.restore')
                          : t('organization.entities.archive')}
                      </Button>
                    ) : null}
                  </InlineStack>
                ))}
              </BlockStack>
            )}

            {canManageEntities ? (
              adding ? (
                <BlockStack form gap="300">
                  <TextField
                    label={t('organization.entities.name')}
                    value={entityName}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityName}
                    helpText={t('organization.entities.invoiceHelp')}
                  />
                  <Select
                    label={t('organization.entities.country')}
                    options={countries as { label: string; value: string }[]}
                    value={entityCountry}
                    disabled={pending}
                    onChange={setEntityCountry}
                  />
                  <TextField
                    label={t('organization.entities.type')}
                    value={entityType}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityType}
                    helpText={t('organization.entities.type.help')}
                  />
                  <TextField
                    label={t('organization.entities.tax')}
                    value={entityTax}
                    autoComplete="off"
                    disabled={pending}
                    onChange={setEntityTax}
                    helpText={t('organization.entities.tax.help')}
                  />
                  <InlineStack gap="200">
                    <Button
                      submit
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
                            setError(result.error ?? t('organization.entities.failed'));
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
                      {t('organization.entities.save')}
                    </Button>
                    <Button disabled={pending} onClick={() => setAdding(false)}>
                      {t('organization.entities.cancel')}
                    </Button>
                  </InlineStack>
                </BlockStack>
              ) : (
                <InlineStack gap="200">
                  <Button onClick={() => setAdding(true)}>{t('organization.entities.add')}</Button>
                </InlineStack>
              )
            ) : null}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingSm">{t('organization.stores.title')}</Text>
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
                    {store.type ? <Badge>{enumLabel(t, 'stores.type', store.type)}</Badge> : null}
                    {store.status && store.status !== 'active' ? (
                      <Badge tone="critical">{enumLabel(t, 'stores.status', store.status)}</Badge>
                    ) : null}
                    {entity ? (
                      <Text as="span" tone="subdued" variant="bodySm">
                        {entity.name}
                      </Text>
                    ) : null}
                  </InlineStack>
                );
              })}
            </BlockStack>
          </BlockStack>
        </Card>

        {staff ? (
          // No store is open here, so there is no store's clock to take.
          <StoreTime clock={{ timeZone: 'UTC', locale }}>
            <StaffAccess overview={staff} viewerId={currentUserId} />
          </StoreTime>
        ) : (
          <Card>
            <BlockStack gap="100">
              <Text as="h2" variant="headingSm">{t('organization.users.title')}</Text>
              <Text as="p" tone="subdued">
                {t('organization.users.hidden')}
              </Text>
            </BlockStack>
          </Card>
        )}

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
                  <Text as="span" fontWeight="medium">{roleLabel(t, { name: role.name, system: role.system, preset: role.preset ?? null })}</Text>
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
                      <Button size="slim" loading={pending} onClick={() => setDeleting(role)}>
                        {t('organization.roles.delete')}
                      </Button>
                    </>
                  ) : null}
                </InlineStack>
              ))}
            </BlockStack>

            {canManageUsers && grantable.length > 0 ? (
              <BlockStack form gap="200">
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
                  {offered.map((permission) => (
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
                        {permissionLabel(t, permission)}
                        {holding.includes(permission.key)
                          ? ''
                          : ` — ${t('organization.roles.notYours')}`}
                      </Text>
                    </label>
                  ))}
                </BlockStack>
                {hidden > 0 ? (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {hidden === 1
                      ? t('organization.roles.hidden.one')
                      : t('organization.roles.hidden.many', { count: hidden })}
                  </Text>
                ) : null}
                <div>
                  <Button
                    submit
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
              {t('organization.missing.title')}
            </Text>
            <Text as="p" tone="subdued">
              {t('organization.missing.body')}
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>

      <Modal
        open={deleting !== null}
        destructive
        title={t('organization.roles.delete.title', { name: deleting?.name ?? '' })}
        onClose={() => setDeleting(null)}
        secondaryAction={{ content: t('organization.roles.cancelEdit'), onAction: () => setDeleting(null) }}
        primaryAction={{
          content: t('organization.roles.delete'),
          onAction: () => {
            if (deleting) discardRole(deleting.id);
          },
        }}
      >
        <Text as="p">{t('organization.roles.delete.body')}</Text>
      </Modal>
    </Page>
  );
}
