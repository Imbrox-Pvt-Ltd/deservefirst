'use client';

/**
 * Web · components/DeveloperStores.tsx
 * The three ways a builder relates to a store, as three tabs.
 *
 * The rows, the create form and the access request all come from
 * `PartnerStores` — this only decides which stores belong under which tab and
 * draws the tabs. Reimplementing the table here would be the second copy that
 * disagrees with the first the next time either changes (R3).
 *
 * Every tab shows something true. `Client transfer` lists the stores you built
 * that can actually be handed over, because that is the set the action applies
 * to — a tab claiming to track transfers in flight would be describing state
 * this platform does not record, which is parity theatre (R12).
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
  readonly canRequest: boolean;
}

const TABS: readonly {
  readonly id: DevStoreTab;
  readonly labelKey: string;
  /** Said on the empty state, so an empty tab still explains itself. */
  readonly whenEmpty: string;
}[] = [
  {
    id: 'dev',
    labelKey: 'developer.stores.tab.dev',
    whenEmpty: 'Stores you created to build and test in. Create one below.',
  },
  {
    id: 'client_transfer',
    labelKey: 'stores.type.clientTransfer',
    whenEmpty:
      'A store you built appears here once it is ready to hand to its owner. Nothing is waiting to be transferred.',
  },
  {
    id: 'collaborations',
    labelKey: 'developer.stores.tab.collaborations',
    whenEmpty:
      'Stores a merchant has let you into, and the ones you have asked about. Ask for access below.',
  },
];

/**
 * Which stores belong under a tab.
 *
 * `createdByPartner` is the whole distinction: a store you made is yours to
 * develop in and to transfer, a store you were let into is somebody else's.
 */
function storesFor(tab: DevStoreTab, stores: readonly PartnerStoreDto[]): PartnerStoreDto[] {
  switch (tab) {
    case 'dev':
      return stores.filter((entry) => entry.createdByPartner);
    case 'client_transfer':
      // Only what the transfer action can actually be used on: a store you
      // built and still hold. Anything else would be a row with a dead button.
      return stores.filter((entry) => entry.createdByPartner && entry.status === 'active');
    case 'collaborations':
      return stores.filter((entry) => !entry.createdByPartner);
  }
}

export function DeveloperStores({ orgId, tab, stores, canRequest }: DeveloperStoresProps) {
  const t = useTranslate();
  const router = useRouter();
  const selected = Math.max(0, TABS.findIndex((entry) => entry.id === tab));
  const shown = storesFor(tab, stores);
  const active = TABS[selected]!;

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
                <Text as="h2" variant="headingMd">
                  Nothing here yet
                </Text>
                <Text as="p" tone="subdued">
                  {active.whenEmpty}
                </Text>
              </BlockStack>
            </Box>
          </Card>
        ) : null}

        {/**
         * The list and its forms, unchanged. `PartnerStores` renders the create
         * and request panels itself, which is why they are reachable from every
         * tab — asking for access is not a thing you should have to change tab
         * to do.
         */}
        <PartnerStores partnerId={orgId} stores={shown} canRequest={canRequest} />
      </BlockStack>
    </Page>
  );
}
