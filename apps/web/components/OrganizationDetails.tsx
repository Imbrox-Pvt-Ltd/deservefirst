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

import { Badge, BlockStack, Card, InlineStack, Link, Page, Text } from '@deservefirst/ui';
import { storePaths } from '@deservefirst/contracts';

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

export interface OrganizationProfileDto {
  readonly id: string;
  readonly name: string;
  readonly entities: readonly OrganizationEntityDto[];
  readonly stores: readonly OrganizationStoreDto[];
  readonly memberCount: number;
}

export function OrganizationDetails({ profile }: { readonly profile: OrganizationProfileDto }) {
  return (
    <Page title="Organization" subtitle="The business these stores trade under">
      <BlockStack gap="400">
        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingMd">
              {profile.name}
            </Text>
            <Text as="p" tone="subdued">
              {profile.stores.length === 1 ? '1 store' : `${profile.stores.length} stores`} ·{' '}
              {profile.memberCount === 1 ? '1 person' : `${profile.memberCount} people`}
            </Text>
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
                  <InlineStack key={entity.id} gap="200" blockAlign="center">
                    <Text as="span" fontWeight="medium">
                      {entity.name}
                    </Text>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {[entity.companyType, entity.countryCode].filter(Boolean).join(' · ')}
                    </Text>
                    {entity.archivedAt ? <Badge>Archived</Badge> : null}
                  </InlineStack>
                ))}
              </BlockStack>
            )}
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
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              What is not here yet
            </Text>
            <Text as="p" tone="subdued">
              Renaming the organisation, adding a legal entity, and organisation-level users,
              roles and security policy are not part of this install. Staff with access to a
              particular store are listed in that store’s settings, under Users.
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
