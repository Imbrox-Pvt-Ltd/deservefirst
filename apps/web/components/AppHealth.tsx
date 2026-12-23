'use client';

/**
 * Web · components/AppHealth.tsx
 * One app's API health.
 *
 * Ordered by what the author cannot already see from their own logs. Deprecated
 * calls lead however few there are, because a single call to something being
 * removed is a release that WILL break and nothing on their side says so; a
 * thousand 404s is an app already broken, whose author knows.
 *
 * The app's errors and ours are separate numbers. One "error rate" hides which
 * of two conversations they are about to have.
 * Layer: web.
 */

import { Badge, Banner, BlockStack, Card, IndexTable, InlineGrid, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

import type { AppHealthDto } from '../lib/types';

export function AppHealth({
  appName,
  health,
  backUrl,
}: {
  appName: string;
  health: AppHealthDto;
  /**
   * Where "Apps" goes back to.
   *
   * Passed in rather than built here: this screen is reached from the partner
   * surface AND from the Dev Dashboard, and a hardcoded `/partners/…` sent a
   * builder out of the shell they were working in.
   */
  backUrl: string;
}) {
  const t = useTranslate();
  const tiles = [
    { label: t('app.health.calls'), value: health.total, hint: t('app.health.hint.days', { days: health.days }) },
    { label: t('app.health.yourErrors'), value: health.clientErrors, hint: t('app.health.hint.yourErrors') },
    { label: t('app.health.ourErrors'), value: health.serverErrors, hint: t('app.health.hint.ourErrors') },
    { label: t('app.health.deprecated'), value: health.deprecatedCalls, hint: t('app.health.hint.deprecated') },
  ];

  return (
    <Page
      title={t('page.app.apiHealth.titled', { name: appName })}
      backAction={{ content: t('nav.section.apps'), url: backUrl }}
    >
      <BlockStack gap="400">
        {health.headline ? (
          <Banner tone={health.deprecatedCalls > 0 ? 'warning' : 'critical'} title={t('banner.apps.worthLooking')}>
            <Text as="p">{health.headline}</Text>
          </Banner>
        ) : null}

        <InlineGrid columns={{ xs: 1, sm: 4 }} gap="400">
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

        {health.deprecations.length > 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {t('app.health.beingRemoved')}
              </Text>
              {health.deprecations.map((entry) => (
                <Text as="p" key={entry.deprecation}>
                  {t(entry.calls === 1 ? 'app.health.deprecation.one' : 'app.health.deprecation.many', {
                    name: entry.deprecation,
                    count: entry.calls,
                  })}
                </Text>
              ))}
            </BlockStack>
          </Card>
        ) : null}

        {health.slowest.length > 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {t('app.health.slowest')}
              </Text>
              {health.slowest.map((entry) => (
                <InlineStack key={entry.path} align="space-between">
                  <Text as="span">{entry.path}</Text>
                  <Text as="span" tone="subdued">
                    {t('app.health.slowest.detail', { ms: entry.averageMs, count: entry.calls })}
                  </Text>
                </InlineStack>
              ))}
            </BlockStack>
          </Card>
        ) : null}

        <Card>
          {health.recent.length === 0 ? (
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {t('app.health.empty.title')}
              </Text>
              <Text as="p" tone="subdued">
                {t('app.health.empty.body')}
              </Text>
            </BlockStack>
          ) : (
            <IndexTable
              resourceName={{
                singular: t('app.health.resource.one'),
                plural: t('app.health.resource.many'),
              }}
              itemCount={health.recent.length}
              selectable={false}
              headings={[
                { title: t('app.health.column.when') },
                { title: t('app.health.column.request') },
                { title: t('app.health.column.status') },
                { title: t('app.health.column.took') },
              ]}
            >
              {health.recent.map((entry, index) => (
                <IndexTable.Row id={`${entry.at}-${index}`} key={`${entry.at}-${index}`} position={index}>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued" variant="bodySm">
                      {new Date(entry.at).toLocaleTimeString()}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <BlockStack gap="50">
                      <Text as="span">
                        {entry.method} {entry.path}
                      </Text>
                      {entry.deprecation ? (
                        <Text as="span" tone="critical" variant="bodySm">
                          {entry.deprecation}
                        </Text>
                      ) : null}
                    </BlockStack>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Badge
                      tone={
                        entry.status >= 500 ? 'critical' : entry.status >= 400 ? 'attention' : 'success'
                      }
                    >
                      {String(entry.status)}
                    </Badge>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued">
                      {entry.durationMs}ms
                    </Text>
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}
