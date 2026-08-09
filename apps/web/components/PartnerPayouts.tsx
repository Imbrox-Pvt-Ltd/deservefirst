'use client';

/**
 * Web · components/PartnerPayouts.tsx
 * What the platform owes the partner, and how it would reach them.
 *
 * Deliberately a shell. No money moves in this install: nothing records an
 * earning and no settlement provider is wired, so there is no balance to show
 * and no payout to request. A "Request payout" button here would be the single
 * most damaging fake control on the surface (R5) — money is the one thing a
 * partner will not check twice before believing.
 *
 * When settlement arrives it arrives as a provider behind this page, the same
 * way payments and shipping plug in: the screen asks for a balance and a
 * schedule, and whatever is registered answers. No processor is named here, so
 * naming one later changes configuration rather than this file (§4.6).
 * Layer: web.
 */

import { BlockStack, Box, Card, EmptyState, Page, Text, useTranslate } from '@deservefirst/ui';

export interface PartnerPayoutsProps {
  readonly partnerId: string;
}

export function PartnerPayouts(_props: PartnerPayoutsProps) {
  const t = useTranslate();

  return (
    <Page title={t('payouts.title')} subtitle={t('payouts.subtitle')}>
      <BlockStack gap="400">
        <Card padding="0">
          <EmptyState
            art="money"
            heading={t('payouts.empty.title')}
            description={t('payouts.empty.body')}
          />
        </Card>

        <Card>
          <Box padding="200">
            <BlockStack gap="200" inlineAlign="start">
              <Text as="h3" variant="headingSm">{t('payouts.method.title')}</Text>
              <Text as="p" tone="subdued">{t('payouts.method.body')}</Text>
              <Text as="p" tone="subdued">{t('payouts.method.who')}</Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
