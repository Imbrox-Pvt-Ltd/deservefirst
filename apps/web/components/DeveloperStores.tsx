'use client';

/**
 * Web · components/DeveloperStores.tsx
 * The two ways a builder relates to a store, as two tabs.
 *
 * The rows and the create form come from `PartnerStores` — this only decides which stores belong under which tab and
 * draws the tabs. Reimplementing the table here would be the second copy that
 * disagrees with the first the next time either changes (R3).
 *
 * There was a tab for handing a store to a client. Nobody was asked who the
 * client is, so nothing was handed over, and it is not offered for now.
 * Layer: web.
 */

import { BlockStack, Box, Card, IndexFilters, Page, Text, useTranslate } from '@deservefirst/ui';
import { useRouter } from 'next/navigation';

import { PartnerStores } from './PartnerStores';
import type { PartnerStoreDto } from '../lib/types';
import { developerPaths, type DevStoreTab } from '@deservefirst/contracts';

export interface DeveloperStoresProps {
  readonly orgId: string;
  readonly tab: DevStoreTab;
  readonly stores: readonly PartnerStoreDto[];
  /** Handles of the stores this person can enter. */
  readonly open: readonly string[];
  readonly canRequest: boolean;
}

const TABS: readonly {
  readonly id: DevStoreTab;
  readonly labelKey: string;
  /** A catalogue key, said on the empty state so an empty tab still explains itself. */
  readonly whenEmpty: string;
}[] = [
  {
    id: 'dev',
    labelKey: 'developer.stores.tab.dev',
    whenEmpty: 'developer.stores.empty.dev',
  },
  {
    id: 'collaborations',
    labelKey: 'developer.stores.tab.collaborations',
    whenEmpty:
      'developer.stores.empty.collaborations',
  },
];

/**
 * Which stores belong under a tab.
 *
 * `createdByPartner` is the whole distinction: a store you made is yours to
 * develop in, a store you were let into is somebody else's.
 */
function storesFor(tab: DevStoreTab, stores: readonly PartnerStoreDto[]): PartnerStoreDto[] {
  switch (tab) {
    case 'dev':
      return stores.filter((entry) => entry.createdByPartner);
    default:
      return stores.filter((entry) => !entry.createdByPartner);
  }
}

export function DeveloperStores({ orgId, tab, stores, open, canRequest }: DeveloperStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const selected = Math.max(0, TABS.findIndex((entry) => entry.id === tab));
  // An address with the old transfer tab opens the first one.
  const active = TABS[selected]!;
  const shown = storesFor(active.id, stores);

  return (
    <Page title={t('nav.developer.stores')} subtitle={t('page.developerStores.sub')}>
      <BlockStack gap="400">
        {/**
          * `IndexFilters` rather than a row of buttons: it renders a real
          * `tablist` with `tab` roles, so arrow keys move between them and a
          * screen reader announces "2 of 3". Buttons look identical and give
          * none of that.
          */}
        <IndexFilters
          tabs={TABS.map((entry) => ({ id: entry.id, content: t(entry.labelKey) }))}
          selected={selected}
          // Navigating rather than setting state: the tab is in the URL, so it
          // survives a reload and can be linked to.
          // The URL is built from the contract HERE rather than handed in as a
          // function: a server component cannot pass one to a client component,
          // and the client already has the org id it needs.
          onSelect={(index: number) => router.push(developerPaths.stores(orgId, TABS[index]!.id))}
        />

        {shown.length === 0 ? (
          <Card>
            <Box padding="400">
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd"> {t('developer.stores.empty')} </Text>
                <Text as="p" tone="subdued">
                  {t(active.whenEmpty)}
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}

        {/**
         * The list and its form, unchanged. `PartnerStores` renders the create
         * panel itself, which is why it is reachable from every tab.
         */}
        <PartnerStores partnerId={orgId} own={active.id === 'dev'} stores={shown} open={open} canRequest={canRequest} />
      </BlockStack>
    </Page>
  );
}
