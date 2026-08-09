'use client';

/**
 * Web · components/PartnerAds.tsx
 * App advertising — the reference's own section, and what this install does not do.
 *
 * The temptation here is a dashboard: impressions, spend, a chart with a
 * pleasing curve. Every number on it would be invented, and an author would
 * make a budget decision on it. That is precisely the fabrication R5 exists to
 * refuse, and it is worse than an empty page because it is believable.
 *
 * So the page says the three things an author actually needs: that placements
 * are not sold here, that nothing is being spent, and where the traffic they DO
 * get is visible — the app's own logs, which are real.
 * Layer: web.
 */

import { BlockStack, Card, EmptyState, Link, Page, Text } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';

export interface PartnerAdsProps {
  readonly partnerId: string;
}

export function PartnerAds({ partnerId }: PartnerAdsProps) {
  return (
    <Page title="App ads" subtitle="Paid placement for the apps this organisation publishes">
      <BlockStack gap="400">
        <Card padding="0">
          <EmptyState
            art="layout"
            heading="Ads are not sold on this platform yet"
            description="There is no ad marketplace, no campaign to create and nothing being charged. When placements exist, campaigns and their spend will appear here."
            detail="No campaign is running, so nothing is being spent. This page shows nothing rather than an example dashboard, because invented impressions are a number somebody would budget against."
          />
        </Card>

        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              Where your app’s traffic is visible today
            </Text>
            <Text as="p" tone="subdued">
              Installs and API calls are recorded per app. That is real traffic rather than
              paid reach, and it is the only measurement this platform can honestly show you.
            </Text>
            <Text as="p">
              <Link url={developerPaths.apps(partnerId)}>Open App distribution</Link>
            </Text>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
