'use client';

/**
 * Web · components/DeveloperStores.tsx
 * Every store the organization built or was let into, in one table.
 *
 * What kind of store it is stands in a column. There is no way here to ask for
 * a client's store or to hand one over: neither is offered yet.
 * Layer: web.
 */

import { useState } from 'react';

import { BlockStack, Page, Text, useTranslate } from '@deservefirst/ui';

import { PartnerStores } from './PartnerStores';
import { SearchedList } from './SearchedList';
import { CreateStoreDialog } from './partners/CreateStoreDialog';
import type { PartnerStoreDto } from '../lib/types';

export interface DeveloperStoresProps {
  readonly orgId: string;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
  /** Members may look; creating a store is an admin's call. */
  readonly canRequest: boolean;
}

export function DeveloperStores({ orgId, stores, open, canRequest }: DeveloperStoresProps) {
  const t = useTranslate();
  const [creating, setCreating] = useState(false);

  return (
    <Page
      fullWidth
      title={t('nav.developer.stores')}
      primaryAction={
        canRequest ? { content: t('partnerStores.create'), onAction: () => setCreating(true) } : undefined
      }
    >
      <BlockStack gap="400">
        <SearchedList
          items={stores}
          words={(entry) => [entry.storeName, entry.storeHandle]}
          label={t('partnerStores.search')}
          empty={{ title: t('partnerStores.empty.title.own'), body: t('developer.stores.empty.dev') }}
        >
          {(found) => <PartnerStores orgId={orgId} stores={found} open={open} />}
        </SearchedList>
        {stores.some((entry) => !entry.createdByPartner) ? (
          <Text as="p" tone="subdued">{t('partnerStores.ask.notOffered')}</Text>
        ) : null}
      </BlockStack>
      {canRequest ? (
        <CreateStoreDialog partnerId={orgId} open={creating} onClose={() => setCreating(false)} />
      ) : null}
    </Page>
  );
}
