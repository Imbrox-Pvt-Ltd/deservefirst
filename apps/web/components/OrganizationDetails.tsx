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
} from '@deservefirst/ui';
import { storePaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  addBusinessEntity,
  renameOrganization,
  setBusinessEntityArchived,
} from '../app/actions/organization';

export interface OrganizationEntityDto {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string | null;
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
}: {
  readonly profile: OrganizationProfileDto;
  readonly members: readonly OrganizationMemberDto[];
  readonly canManage: boolean;
  readonly canSeeUsers: boolean;
  /** Its own permission — inventing the company that invoices is a bigger act. */
  readonly canManageEntities: boolean;
  readonly countries: readonly { value: string; label: string }[];
}) {
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [adding, setAdding] = useState(false);
  const [entityName, setEntityName] = useState('');
  const [entityCountry, setEntityCountry] = useState('US');
  const [entityType, setEntityType] = useState('');
  const [entityTax, setEntityTax] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
                        {[entity.companyType, entity.countryCode].filter(Boolean).join(' · ')}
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
                    <Link url={storePaths.root(store.handle)} removeUnderline>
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
                  </InlineStack>
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              What is not here yet
            </Text>
            <Text as="p" tone="subdued">
              Inviting and removing users, custom roles and the security policy are not part of
              this install. An invitation needs an email and an acceptance, and half of that
              would add people who cannot sign in.
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
