'use client';

/**
 * Web · components/OrganizationDetails.tsx
 * The organization: its name, the companies and stores under it, who works
 * here and what each role may do.
 *
 * The number of a tax registration is never served, only that there is one.
 * Layer: web.
 */

import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  EmptyState,
  enumLabel,
  IndexTable,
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
import { organizationPaths, settingsPaths } from '@deservefirst/contracts';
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
  storeHandle,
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
  /** That store, in whose settings each company has a page. */
  readonly storeHandle?: string;
}) {
  const t = useTranslate();
  const readerLocale = useLocale();
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [renaming, setRenaming] = useState(false);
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
    (renaming && name !== profile.name) ||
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
      setRenaming(false);
      router.refresh();
    });

  const addEntity = () =>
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
    });

  const archiveEntity = (entity: OrganizationEntityDto) =>
    startTransition(async () => {
      setError(null);
      const result = await setBusinessEntityArchived(profile.id, entity.id, entity.archivedAt === null);
      if (!result.ok) setError(result.error ?? t('organization.failed'));
      else router.refresh();
    });

  /** In the dialog that is open, or else on the page. */
  const failure = error ? (
    <div ref={reason} tabIndex={-1}>
      <Banner tone="critical" title={t('organization.error.title')} onDismiss={() => setError(null)}>
        <Text as="p">{error}</Text>
      </Banner>
    </div>
  ) : null;
  const counts = [
    profile.stores.length === 1
      ? t('organization.counts.stores.one')
      : t('organization.counts.stores.many', { count: profile.stores.length }),
    profile.memberCount === 1
      ? t('organization.counts.people.one')
      : t('organization.counts.people.many', { count: profile.memberCount }),
  ].join(' · ');

  return (
    <Page
      title={profile.name}
      // The words the page around this one gives the tab: two different ones would
      // each put their own back, without end.
      windowTitle={t('organization.title')}
      subtitle={counts}
      backAction={backTo ? { content: t('nav.store.settings'), url: backTo } : undefined}
      secondaryActions={
        [
          ...(canManage
            ? [{
                content: t('organization.rename'),
                onAction: () => {
                  setError(null);
                  setName(profile.name);
                  setRenaming(true);
                },
              }]
            : []),
          { content: t('org.program.title'), url: organizationPaths.partnerProgram(profile.id) },
        ]
      }
    >
      <BlockStack gap="600">
        {renaming || adding ? null : failure}
        {canManage ? null : <Text as="p" tone="subdued">{t('organization.readOnly')}</Text>}

        <section className="df-section">
          <div className="df-section__head">
            <div className="df-section__words">
              <Text as="h2" variant="headingMd">{t('organization.entities.title')}</Text>
              <Text as="p" tone="subdued">{t('organization.entities.description')}</Text>
            </div>
            {canManageEntities ? (
              <Button
                icon="plus"
                onClick={() => {
                  setError(null);
                  setAdding(true);
                }}
              >
                {t('organization.entities.new')}
              </Button>
            ) : null}
          </div>
          <Card padding="0">
            {profile.entities.length === 0 ? (
              <EmptyState heading={t('organization.entities.none')} description={t('organization.entities.empty')} />
            ) : (
              <IndexTable
                resourceName={{ singular: t('organization.list.entity'), plural: t('organization.list.entity.plural') }}
                itemCount={profile.entities.length}
                selectable={false}
                headings={[
                  { title: t('organization.column.entity') },
                  { title: t('organization.column.status') },
                  { title: t('organization.column.type') },
                  { title: '' },
                ]}
              >
                {profile.entities.map((entity, index) => (
                  <IndexTable.Row id={entity.id} key={entity.id} position={index}>
                    <IndexTable.Cell asHeader>
                      {storeHandle ? (
                        <Link url={settingsPaths.businessDetails(storeHandle, entity.id)} removeUnderline>{entity.name}</Link>
                      ) : (
                        <Text as="span" fontWeight="medium">{entity.name}</Text>
                      )}
                      <Text as="p" tone="subdued" variant="bodySm">
                        {[
                          entity.countryName ?? entity.countryCode,
                          entity.hasTaxRegistrationId ? t('organization.entities.taxOnFile') : null,
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    </IndexTable.Cell>
                    <IndexTable.Cell>
                      <Badge tone={entity.archivedAt ? undefined : 'success'}>
                        {t(entity.archivedAt ? 'organization.entities.archived' : 'organization.entities.active')}
                      </Badge>
                    </IndexTable.Cell>
                    <IndexTable.Cell>{entity.companyType ?? '—'}</IndexTable.Cell>
                    <IndexTable.Cell alignment="end">
                      {canManageEntities ? (
                        <Button variant="tertiary" disabled={pending} onClick={() => archiveEntity(entity)}>
                          {t(entity.archivedAt ? 'organization.entities.restore' : 'organization.entities.archive')}
                        </Button>
                      ) : null}
                    </IndexTable.Cell>
                  </IndexTable.Row>
                ))}
              </IndexTable>
            )}
          </Card>
        </section>

        <section className="df-section">
          <div className="df-section__head">
            <Text as="h2" variant="headingMd">{t('organization.stores.title')}</Text>
            <Button url={organizationPaths.createStore(profile.id)}>{t('organization.stores.create')}</Button>
          </div>
          <Card padding="0">
            <IndexTable
              resourceName={{ singular: t('partner.list.store'), plural: t('partner.list.store.plural') }}
              itemCount={profile.stores.length}
              selectable={false}
              headings={[
                { title: t('organization.column.store') },
                { title: t('organization.column.status') },
                { title: t('organization.column.type') },
                { title: t('organization.column.entity') },
              ]}
            >
              {profile.stores.map((store, index) => (
                <IndexTable.Row id={store.id} key={store.id} position={index}>
                  <IndexTable.Cell asHeader>
                    {/* Through the entry route, like the switcher: a bare store
                        address leaves the session on the store it was on, and
                        shows that store's data under this name (B17-005). */}
                    <Link url={`/enter/${store.handle}`} removeUnderline>{store.name}</Link>
                    <Text as="p" tone="subdued" variant="bodySm">{store.handle}</Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    {store.status ? (
                      <Badge tone={store.status === 'active' ? 'success' : 'critical'}>
                        {enumLabel(t, 'stores.status', store.status)}
                      </Badge>
                    ) : '—'}
                  </IndexTable.Cell>
                  <IndexTable.Cell>{store.type ? enumLabel(t, 'stores.type', store.type) : '—'}</IndexTable.Cell>
                  <IndexTable.Cell>
                    {profile.entities.find((entity) => entity.id === store.businessEntityId)?.name ?? '—'}
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          </Card>
        </section>

        {staff ? (
          // No store is open here, so there is no store's clock to take.
          <StoreTime clock={{ timeZone: 'UTC', locale }}>
            <StaffAccess overview={staff} viewerId={currentUserId} />
          </StoreTime>
        ) : (
          <Card title={t('organization.users.title')}>
            <BlockStack gap="100">
              <Text as="p" tone="subdued">
                {t('organization.users.hidden')}
              </Text>
            </BlockStack>
          </Card>
        )}

        <Card title={t('organization.roles.title')} description={t('organization.roles.description')}>
          <BlockStack gap="300">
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
      </BlockStack>

      <Modal
        open={renaming}
        title={t('organization.rename')}
        onClose={() => {
          if (!pending) setRenaming(false);
        }}
        secondaryAction={{ content: t('organization.entities.cancel'), disabled: pending, onAction: () => setRenaming(false) }}
        primaryAction={{
          content: t('organization.save'),
          loading: pending,
          disabled: pending || name.trim() === '' || name === profile.name,
          onAction: rename,
        }}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && name.trim() !== '' && name !== profile.name) rename();
          }}
        >
          <BlockStack gap="300">
            {failure}
            <TextField
              label={t('organization.name')}
              value={name}
              autoComplete="off"
              disabled={pending}
              onChange={setName}
              helpText={t('organization.name.help')}
            />
          </BlockStack>
        </form>
      </Modal>

      <Modal
        open={adding}
        title={t('organization.entities.add')}
        onClose={() => {
          if (!pending) setAdding(false);
        }}
        secondaryAction={{ content: t('organization.entities.cancel'), disabled: pending, onAction: () => setAdding(false) }}
        primaryAction={{
          content: t('organization.entities.save'),
          loading: pending,
          disabled: pending || entityName.trim() === '',
          onAction: addEntity,
        }}
      >
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && entityName.trim() !== '') addEntity();
          }}
        >
          <BlockStack gap="300">
            {failure}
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
            <button type="submit" hidden />
          </BlockStack>
        </form>
      </Modal>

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
