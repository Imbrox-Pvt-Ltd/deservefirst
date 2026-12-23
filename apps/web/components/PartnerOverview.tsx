'use client';

/**
 * Web · components/PartnerOverview.tsx
 * What the agency is waiting on, and what it can already reach.
 *
 * Pending requests lead, because they are the only thing on this surface that
 * is blocked on somebody else. Everything else the partner can act on alone.
 * Layer: web.
 */

import { BlockStack, Box, Card, InlineGrid, InlineStack, Link, Page, Text, useTranslate } from '@deservefirst/ui';
import { developerPaths, partnerPaths } from '@deservefirst/contracts';

import type { PartnerStoreDto } from '../lib/types';

export interface PartnerOverviewProps {
  readonly partnerId: string;
  readonly partnerName: string;
  readonly stores: readonly PartnerStoreDto[];
}

export function PartnerOverview({ partnerId, partnerName, stores }: PartnerOverviewProps) {
  const active = stores.filter((entry) => entry.status === 'active');
  const waiting = stores.filter((entry) => entry.status === 'pending');
  const built = stores.filter((entry) => entry.createdByPartner && entry.status !== 'revoked');

  const t = useTranslate();

  const tiles = [
    { label: t('partner.overview.clientStores'), value: active.length, hint: 'You have access today' },
    { label: t('partner.overview.waiting'), value: waiting.length, hint: 'They decide, not you' },
    { label: t('partner.overview.built'), value: built.length, hint: 'Yours until you transfer them' },
  ];

  /**
   * Where the work actually happens, as a panel rather than a paragraph.
   *
   * Every one of these is a real route this install serves — the reference's
   * home is dense with entry points, and an overview that is three numbers and
   * white space is the "sparse" reading the last batch earned. Adding a tile
   * for something we have not built would be the other failure (R5), so the
   * list is exactly what the rail can already open.
   */
  const destinations = [
    {
      label: t('nav.partner.stores'),
      href: developerPaths.stores(partnerId),
      hint: 'Development stores, client transfers, and stores you collaborate on.',
    },
    {
      label: t('nav.partner.sales'),
      href: partnerPaths.leads(partnerId),
      hint: 'Merchants you have referred, and what came of them.',
    },
    {
      // The rail says `App distribution`; this tile says `Apps`. Same slot,
      // different words, so a dedicated key rather than a reuse that would
      // change one of the two screens' English.
      label: t('partner.overview.apps'),
      href: partnerPaths.apps(partnerId),
      hint: 'The apps this organisation publishes.',
    },
    {
      label: t('nav.partner.themes'),
      href: partnerPaths.themes(partnerId),
      hint: 'Themes you offer to merchants.',
    },
    {
      label: t('nav.partner.payouts'),
      href: partnerPaths.payouts(partnerId),
      hint: 'Earnings from referrals, and how they are paid out.',
    },
    {
      label: t('nav.partner.settings'),
      href: partnerPaths.settings(partnerId),
      hint: 'The organisation, its people, and API access.',
    },
  ];

  /**
   * The organisation's own name, or the stand-in KEY the route hands down when
   * the `/partners` read failed (**B82-029**). `t()` returns a real name
   * unchanged, so this resolves the stand-in without touching the merchant's.
   */
  return (
    <Page title={t(partnerName)} subtitle={t('page.partnerOverview.sub')}>
      <BlockStack gap="500">
        <InlineGrid columns={{ xs: 1, sm: 3 }} gap="400">
          {tiles.map((tile) => (
            <Card key={tile.label}>
              <BlockStack gap="100">
                <Text as="p" tone="subdued" variant="bodySm">
                  {tile.label}
                </Text>
                <Text as="p" variant="heading2xl">
                  {String(tile.value)}
                </Text>
                <Text as="p" tone="subdued" variant="bodySm">
                  {tile.hint}
                </Text>
              </BlockStack>
            </Card>
          ))}
        </InlineGrid>

        {waiting.length > 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                Waiting on a merchant
              </Text>
              {waiting.map((entry) => (
                <Text as="p" key={entry.id} tone="subdued">
                  {/**
                   * Name, then handle, and an internal id NEVER as the label.
                   *
                   * This printed the raw UUID whenever a name was missing, which
                   * on the "waiting" list is most of the time — that is the one
                   * place a partner has asked about a store nobody has confirmed
                   * to them yet. A merchant reading it over somebody's shoulder
                   * could not tell which of their shops it meant (gap B03-004).
                   *
                   * A link with no name and no handle is one whose store has
                   * been deleted; saying so beats printing an identifier that
                   * now resolves to nothing.
                   */}
                  {entry.storeName ?? entry.storeHandle ?? 'A store that no longer exists'} — asked
                  for {entry.accessLevel === 'full' ? 'full access' : 'limited access'}
                </Text>
              ))}
            </BlockStack>
          </Card>
        ) : null}

        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            Where to go next
          </Text>
          <InlineGrid columns={{ xs: 1, sm: 2, md: 3 }} gap="400">
            {destinations.map((destination) => (
              <Card key={destination.label}>
                <BlockStack gap="100">
                  <InlineStack gap="200" blockAlign="center">
                    <Text as="h3" variant="headingSm">
                      <Link url={destination.href} removeUnderline>
                        {destination.label}
                      </Link>
                    </Text>
                  </InlineStack>
                  <Box>
                    <Text as="p" tone="subdued" variant="bodySm">
                      {destination.hint}
                    </Text>
                  </Box>
                </BlockStack>
              </Card>
            ))}
          </InlineGrid>
        </BlockStack>
      </BlockStack>
    </Page>
  );
}
