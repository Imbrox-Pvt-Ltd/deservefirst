'use client';

/**
 * Web · components/DeveloperStores.tsx
 * The two ways a builder relates to a store, as two tabs.
 *
 * This decides which stores belong under which tab; the rows are `PartnerStores`,
 * and a new store is asked for in a dialog.
 *
 * There was a tab for handing a store to a client. Nobody was asked who the
 * client is, so nothing was handed over, and it is not offered for now.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { BlockStack, Card, IndexFilters, Page, Text, useTranslate } from '@deservefirst/ui';

import { PartnerStores } from './PartnerStores';
import { CreateStoreDialog } from './partners/CreateStoreDialog';
import type { PartnerStoreDto } from '../lib/types';
import { developerPaths, type DevStoreTab } from '@deservefirst/contracts';

export interface DeveloperStoresProps {
  readonly orgId: string;
  readonly tab: DevStoreTab;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
  /** Members may look; creating a store is an admin's call. */
  readonly canRequest: boolean;
}

const TABS: readonly { readonly id: DevStoreTab; readonly labelKey: string }[] = [
  { id: 'dev', labelKey: 'developer.stores.tab.dev' },
  { id: 'collaborations', labelKey: 'developer.stores.tab.collaborations' },
];

export function DeveloperStores({ orgId, tab, stores, open, canRequest }: DeveloperStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  // An address with the old transfer tab opens the first one.
  const selected = Math.max(0, TABS.findIndex((entry) => entry.id === tab));
  const own = TABS[selected]!.id === 'dev';

  return (
    <Page
      title={t('nav.developer.stores')}
      subtitle={t('page.developerStores.sub')}
      primaryAction={
        canRequest ? { content: t('partnerStores.dev.action'), onAction: () => setCreating(true) } : undefined
      }
    >
      <BlockStack gap="400">
        <Card padding="0">
          {/* In the address, so a tab survives a reload and can be linked to. */}
          <IndexFilters
            tabs={TABS.map((entry) => ({ id: entry.id, content: t(entry.labelKey) }))}
            selected={selected}
            onSelect={(index: number) => router.push(developerPaths.stores(orgId, TABS[index]!.id))}
          />
          <PartnerStores
            orgId={orgId}
            own={own}
            stores={stores.filter((entry) => entry.createdByPartner === own)}
            open={open}
          />
        </Card>
        {own ? null : (
          <Text as="p" tone="subdued">
            {t('partnerStores.ask.notOffered')}
          </Text>
        )}
      </BlockStack>
      {canRequest ? (
        <CreateStoreDialog partnerId={orgId} open={creating} onClose={() => setCreating(false)} />
      ) : null}
    </Page>
  );
}
