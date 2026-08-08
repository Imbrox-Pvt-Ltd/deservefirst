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

import { BlockStack, Box, Card, Page, Text } from '@deservefirst/ui';

export interface PartnerPayoutsProps {
  readonly partnerId: string;
}

export function PartnerPayouts(_props: PartnerPayoutsProps) {
  return (
    <Page title="Payouts" subtitle="Earnings from referrals, and how they are paid out">
      <BlockStack gap="400">
        <Card>
          <Box padding="600">
            <BlockStack gap="300" inlineAlign="start">
              <Text as="h2" variant="headingMd">
                No payouts yet
              </Text>
              <Text as="p" tone="subdued">
                Payouts appear here when referral earnings are recorded. Nothing has
                been earned by this organisation, so there is nothing owed.
              </Text>
            </BlockStack>
          </Box>
        </Card>

        <Card>
          <Box padding="600">
            <BlockStack gap="300" inlineAlign="start">
              <Text as="h3" variant="headingSm">
                Payout method
              </Text>
              <Text as="p" tone="subdued">
                Not configured. This install has no settlement provider, so there is
                no account for money to arrive in and no schedule to show you.
              </Text>
              <Text as="p" tone="subdued">
                Adding one is an administrator&rsquo;s job, not something this page can
                do on your behalf — which is why it does not offer to.
              </Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
