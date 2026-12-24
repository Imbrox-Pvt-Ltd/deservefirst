'use client';

/**
 * Web · components/PartnerPicker.tsx
 * The way in to the partner surface: choose an agency, or start one.
 *
 * Rendered outside the partner shell, because there is no partner to be inside
 * yet. It doubles as the sign-up path — an agency's first visit and a
 * consultant's tenth are the same screen, which is why creating is offered
 * beside the list as well as where the list is empty.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { BlockStack, Card, EmptyState, Page, ResourceItem, ResourceList, Text, useTranslate } from '@deservefirst/ui';

import type { PartnerSummaryDto } from '../lib/types';
import { StandaloneMain } from './StandaloneMain';

/** The one place an organization is made, with every question it is asked. */
const CREATE = '/partners/signup/create-organization';

export function PartnerPicker({ partners }: { partners: readonly PartnerSummaryDto[] }) {
  const router = useRouter();
  const t = useTranslate();
  const create = t('partner.picker.create');

  return (
    <StandaloneMain titleKey="page.partnerAccounts">
      <Page
        narrowWidth
        title={t('page.partnerAccounts')}
        primaryAction={partners.length > 0 ? { content: create, url: CREATE } : undefined}
      >
        {partners.length > 0 ? (
          <Card padding="0">
            {/* Children, not a `renderItem` callback. A render prop cannot
                cross the extension sandbox's message boundary (see the kit's
                README), so the list takes its items the ordinary way. */}
            <ResourceList resourceName={{ singular: t('partner.list.partner'), plural: t('partner.list.partner.plural') }}>
              {partners.map((partner) => (
                <ResourceItem
                  key={partner.id}
                  id={partner.id}
                  onClick={() => router.push(`/partners/${partner.id}`)}
                >
                  {/* Two spans in a row ran together — "Batch Four AgencyYou
                      own this account" — because nothing stacked them. The name
                      and the seat are two facts, and the row is the first thing
                      anyone sees on this surface. */}
                  <BlockStack gap="100">
                    <Text as="span" fontWeight="medium">
                      {partner.name}
                    </Text>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {t(`partner.picker.role.${partner.role}`)}
                    </Text>
                  </BlockStack>
                </ResourceItem>
              ))}
            </ResourceList>
          </Card>
        ) : (
          <EmptyState
            heading={t('partner.picker.none')}
            description={t('partner.picker.none.body')}
            action={{ label: create, url: CREATE }}
          />
        )}
      </Page>
    </StandaloneMain>
  );
}
