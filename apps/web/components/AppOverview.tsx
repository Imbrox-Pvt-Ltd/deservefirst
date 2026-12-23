'use client';

/**
 * Web · components/AppOverview.tsx
 * One app on the Dev Dashboard, and the three surfaces this platform has for it.
 *
 * A hub rather than another list. Every card here opens something real; there
 * is no fabricated "analytics" tile beside them, because a card that opens
 * nothing is the dead control R5 is about. Logs and Webhooks joined Versions,
 * Functions and API health once their screens existed — not before.
 * Layer: web.
 */

import { BlockStack, Box, Card, InlineGrid, Link, Page, Text, useTranslate } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';

import type { PartnerAppDto } from '../lib/types';

export interface AppOverviewProps {
  readonly orgId: string;
  readonly app: PartnerAppDto;
}

export function AppOverview({ orgId, app }: AppOverviewProps) {
  const t = useTranslate();
  const destinations = [
    {
      label: t('app.overview.versions'),
      href: developerPaths.appVersions(orgId, app.id),
      hint: 'What this app has asked merchants to approve, and what they approved.',
    },
    {
      label: t('app.overview.functions'),
      href: developerPaths.appFunctionMonitoring(orgId, app.id),
      hint: 'Code this app runs inside the platform’s own decisions.',
    },
    {
      label: t('app.overview.apiHealth'),
      href: developerPaths.appApiHealth(orgId, app.id),
      hint: 'What this app called, and what came back.',
    },
    {
      label: t('app.overview.logs'),
      href: developerPaths.appLogs(orgId, app.id),
      hint: 'Every call, filterable by type and outcome.',
    },
    {
      label: t('app.overview.webhooks'),
      href: developerPaths.appWebhookMonitoring(orgId, app.id),
      hint: 'The topics this app asked for, and whether we reached it.',
    },
  ];

  return (
    <Page title={app.name} subtitle={t('page.apps.sub')} backAction={{ content: 'Apps', url: developerPaths.apps(orgId) }}>
      <BlockStack gap="500">
        <Card>
          <BlockStack gap="200">
            <Text as="h2" variant="headingSm">
              Client ID
            </Text>
            {/* The identifier an author pastes into their own configuration —
                the single most-copied string on this screen. */}
            <Text as="p" breakWord>
              {app.clientId}
            </Text>
            <Text as="p" tone="subdued" variant="bodySm">
              Its secret is shown once, when the app is created. This platform does not
              keep a copy it could show you again.
            </Text>
          </BlockStack>
        </Card>

        <BlockStack gap="300">
          <Text as="h2" variant="headingMd">
            Where to go next
          </Text>
          <InlineGrid columns={{ xs: 1, sm: 3 }} gap="400">
            {destinations.map((destination) => (
              <Card key={destination.label}>
                <BlockStack gap="100">
                  <Text as="h3" variant="headingSm">
                    <Link url={destination.href} removeUnderline>
                      {destination.label}
                    </Link>
                  </Text>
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
