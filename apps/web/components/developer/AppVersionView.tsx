'use client';

/**
 * Web · components/developer/AppVersionView.tsx
 * One version of an app, to read. Merchants agreed to exactly this, so there
 * is nothing here to change it with.
 * Layer: web.
 */

import { developerPaths } from '@deservefirst/contracts';
import { BlockStack, Button, Card, Layout, Page, Text, useTranslate } from '@deservefirst/ui';

import { useReaderTime } from '../../lib/reader-time';
import type { AppDetailDto, AppVersionDetailDto } from '../../lib/types';
import { VersionBadge } from '../AppVersions';
import { Facts } from './Facts';

export function AppVersionView({ orgId, app, version }: {
  readonly orgId: string;
  readonly app: AppDetailDto;
  readonly version: AppVersionDetailDto;
}) {
  const t = useTranslate();
  const time = useReaderTime();
  const lines = (values: readonly string[]) =>
    values.length === 0 ? t('app.versions.scopes.none') : values.map((value) => <div key={value}><code>{value}</code></div>);
  const events = [
    { id: 'released', at: version.releasedAt, by: version.releasedBy },
    { id: 'created', at: version.createdAt, by: version.createdBy },
  ].filter(({ at }) => at !== null);

  return (
    <Page
      fullWidth
      title={version.name}
      titleMetadata={<VersionBadge version={version} />}
      backAction={{
        content: t('app.overview.versions'),
        url: developerPaths.appVersions(orgId, app.id),
        above: { content: app.name, url: developerPaths.app(orgId, app.id) },
      }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('app.version.details')}</Text>
                <Facts
                  rows={[
                    ...(version.appName ? [[t('app.version.appName'), version.appName] as const] : []),
                    [t('app.version.appUrl'), version.appUrl ? <code>{version.appUrl}</code> : t('app.version.notSet')],
                    [t('app.version.redirects'), lines(version.redirectUris)],
                    ...(version.message ? [[t('app.version.notes'), version.message] as const] : []),
                  ]}
                />
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('app.version.scopes.title')}</Text>
                <Facts rows={[[t('app.version.scopes'), lines(version.scopes)]]} />
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingSm">{t('app.overview.webhooks')}</Text>
                <Facts rows={[[t('app.version.webhooks'), <code key="v">{version.webhookApiVersion}</code>]]} />
              </BlockStack>
            </Card>
          </BlockStack>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('app.version.timeline')}</Text>
              <ol className="dfd-timeline">
                {events.map(({ id, at, by }) => (
                  <li key={id}>
                    <Text as="p" fontWeight="medium">{t(`app.version.event.${id}`)}</Text>
                    <Text as="p" tone="subdued" variant="bodySm">{[time(at!), by].filter(Boolean).join(' · ')}</Text>
                  </li>
                ))}
              </ol>
              {version.current ? <Text as="p" tone="subdued" variant="bodySm">{t('app.version.frozen')}</Text> : null}
              {version.status === 'released' ? (
                <Button url={developerPaths.appVersions(orgId, app.id)}>{t('app.version.all')}</Button>
              ) : null}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
