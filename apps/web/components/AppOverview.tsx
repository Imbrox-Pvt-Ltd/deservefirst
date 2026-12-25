'use client';

/**
 * Web · components/AppOverview.tsx
 * One app on the Dev Dashboard: its screens at the left, and at the right what
 * an author copies into their own configuration.
 *
 * Every row opens something real; there is no chart of installs beside them,
 * because nothing counts installs yet.
 * Layer: web.
 */

import { Badge, BlockStack, Button, Card, Icon, Layout, Link, Page, Text, toast, useTranslate } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';

import type { PartnerAppDto } from '../lib/types';

export interface AppOverviewProps {
  readonly orgId: string;
  readonly app: PartnerAppDto;
  /** The modules known to be switched on; functions go with theirs. */
  readonly modules: readonly string[];
}

export function AppOverview({ orgId, app, modules }: AppOverviewProps) {
  const t = useTranslate();
  const screens = [
    { id: 'logs', url: developerPaths.appLogs(orgId, app.id) },
    { id: 'versions', url: developerPaths.appVersions(orgId, app.id) },
    { id: 'apiHealth', url: developerPaths.appApiHealth(orgId, app.id) },
    { id: 'webhooks', url: developerPaths.appWebhookMonitoring(orgId, app.id) },
    ...(modules.includes('functions')
      ? [{ id: 'functions', url: developerPaths.appFunctionMonitoring(orgId, app.id) }]
      : []),
  ];
  const copy = () =>
    navigator.clipboard.writeText(app.clientId).then(
      () => toast(t('app.credentials.copied')),
      () => toast(t('files.copy.refused')),
    );

  return (
    <Page
      fullWidth
      title={app.name}
      titleMetadata={
        <Badge tone={app.status === 'published' ? 'success' : undefined}>{t(`apps.status.${app.status}`)}</Badge>
      }
    >
      <Layout>
        <Layout.Section>
          <Card padding="0">
            <div className="dfd-rows">
              {screens.map(({ id, url }) => (
                <div className="dfd-row" key={id}>
                  <div>
                    <Text as="h2" variant="headingSm"><Link url={url} removeUnderline>{t(`app.overview.${id}`)}</Link></Text>
                    <Text as="p" tone="subdued" variant="bodySm">{t(`app.overview.hint.${id}`)}</Text>
                  </div>
                  <Icon name="chevron-right" size={16} />
                </div>
              ))}
            </div>
          </Card>
        </Layout.Section>
        <Layout.Section variant="oneThird">
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingSm">{t('app.credentials.title')}</Text>
              <Text as="h3" tone="subdued">{t('app.credentials.id')}</Text>
              <div className="dfd-copy">
                <code>{app.clientId}</code>
                <Button icon="duplicate" accessibilityLabel={t('app.credentials.copy')} onClick={copy} />
              </div>
              <Text as="p" tone="subdued" variant="bodySm">{t('app.credentials.secret')}</Text>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
