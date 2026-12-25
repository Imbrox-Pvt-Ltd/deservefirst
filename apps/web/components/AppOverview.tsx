'use client';

/**
 * Web · components/AppOverview.tsx
 * One app on the Dev Dashboard: its screens at the left, and at the right who
 * has it, its credentials, how merchants get it, and its versions.
 * Layer: web.
 */

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Badge, Banner, BlockStack, Button, Card, Icon, InlineStack, Layout, Link, Modal, Page, Select, Text, useTranslate } from '@deservefirst/ui';
import { developerPaths, partnerPaths } from '@deservefirst/contracts';

import { canBeInstalled, consentPath } from '../lib/install-link';
import type { AppDetailDto } from '../lib/types';
import { VersionBadge } from './AppVersions';
import { Copied } from './developer/Facts';

/** The newest ones; the rest are a click away. */
const SHOWN = 3;

export interface AppOverviewProps {
  readonly orgId: string;
  readonly app: AppDetailDto;
  /** The modules known to be switched on; functions go with theirs. */
  readonly modules: readonly string[];
  /** Stores of this organization that this person can enter. */
  readonly stores: readonly { readonly handle: string; readonly name: string }[];
  /** Members may look; changing an app is an admin's call. */
  readonly canManage: boolean;
}

export function AppOverview({ orgId, app, modules, stores, canManage }: AppOverviewProps) {
  const t = useTranslate();
  const router = useRouter();
  const [installing, setInstalling] = useState(false);
  const [store, setStore] = useState(stores[0]?.handle ?? '');
  const consent = store ? consentPath(app, store) : null;
  const newest = [...app.versions].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')).slice(0, SHOWN);
  const screens = [
    { id: 'logs', url: developerPaths.appLogs(orgId, app.id) },
    { id: 'versions', url: developerPaths.appVersions(orgId, app.id) },
    { id: 'apiHealth', url: developerPaths.appApiHealth(orgId, app.id) },
    { id: 'webhooks', url: developerPaths.appWebhookMonitoring(orgId, app.id) },
    ...(modules.includes('functions')
      ? [{ id: 'functions', url: developerPaths.appFunctionMonitoring(orgId, app.id) }]
      : []),
  ];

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
          <BlockStack gap="400">
            {app.status === 'suspended' ? (
              <Banner tone="critical" title={t('app.suspended')}>{app.suspendedReason ?? t('app.suspended.body')}</Banner>
            ) : null}
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center" gap="200">
                  <Text as="h2" variant="headingSm">{t('app.installs')}</Text>
                  {canBeInstalled(app) && stores.length > 0 ? (
                    <Button onClick={() => setInstalling(true)}>{t('app.install')}</Button>
                  ) : null}
                </InlineStack>
                <Text as="p">{app.installs === 0 ? t('app.installs.none') : app.installs === 1 ? t('app.installs.one') : t('app.installs.many', { count: app.installs })}</Text>
                {canBeInstalled(app) || app.status === 'suspended' ? null : (
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t(app.distributionChosen ? 'app.installs.publishFirst' : 'app.installs.chooseFirst')}
                  </Text>
                )}
              </BlockStack>
            </Card>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center" gap="200">
                  <Text as="h2" variant="headingSm">{t('app.credentials.title')}</Text>
                  <Link url={developerPaths.appSettings(orgId, app.id)}>{t('app.settings.title')}</Link>
                </InlineStack>
                <Text as="h3" tone="subdued">{t('app.credentials.id')}</Text>
                <Copied value={app.clientId} label={t('app.credentials.copy')} />
              </BlockStack>
            </Card>
            <Card padding="0">
              <div className="dfd-row">
                <div>
                  <Text as="h2" variant="headingSm">
                    <Link url={developerPaths.appDistribution(orgId, app.id)} removeUnderline>{t('app.distribution.title')}</Link>
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t(app.distributionChosen ? `app.distribution.${app.distribution}` : 'app.distribution.select')}
                  </Text>
                </div>
                <Icon name="chevron-right" size={16} />
              </div>
            </Card>
            <Card padding="0">
              <div className="dfd-row">
                <div>
                  <Text as="h2" variant="headingSm">
                    <Link url={partnerPaths.appOverview(orgId, app.id)} removeUnderline>{t('app.partnerSide')}</Link>
                  </Text>
                  <Text as="p" tone="subdued" variant="bodySm">
                    {t('app.partnerSide.body')}
                  </Text>
                </div>
                <Icon name="chevron-right" size={16} />
              </div>
            </Card>
            <Card padding="0">
              <div className="dfd-row">
                <Text as="h2" variant="headingSm">
                  <Link url={developerPaths.appVersions(orgId, app.id)} removeUnderline>{t('app.overview.versions')}</Link>
                </Text>
                {canManage ? <Button url={developerPaths.appVersionNew(orgId, app.id)}>{t('app.versions.newShort')}</Button> : null}
              </div>
              {newest.length === 0 ? (
                <div className="dfd-row"><Text as="p" tone="subdued">{t('app.versions.empty')}</Text></div>
              ) : newest.map((version) => (
                <div className="dfd-row" key={version.id}>
                  <div>
                    <InlineStack gap="200" blockAlign="center">
                      <Link url={developerPaths.appVersion(orgId, app.id, version.id)} removeUnderline>{version.name}</Link>
                      <VersionBadge version={version} />
                    </InlineStack>
                    {version.createdBy ? <Text as="p" tone="subdued" variant="bodySm">{version.createdBy}</Text> : null}
                  </div>
                  <Icon name="chevron-right" size={16} />
                </div>
              ))}
            </Card>
          </BlockStack>
        </Layout.Section>
      </Layout>

      <Modal
        open={installing}
        title={t('app.install')}
        onClose={() => setInstalling(false)}
        secondaryAction={{ content: t('partnerStores.dev.cancel'), onAction: () => setInstalling(false) }}
        primaryAction={{
          content: t('app.install.continue'),
          disabled: consent === null,
          onAction: () => { if (consent) router.push(consent); },
        }}
      >
        <BlockStack gap="300">
          <Text as="p">{t('app.install.body')}</Text>
          <Select
            label={t('app.install.choose')}
            value={store}
            onChange={setStore}
            options={stores.map(({ handle, name }) => ({ value: handle, label: name }))}
          />
        </BlockStack>
      </Modal>
    </Page>
  );
}
