'use client';

/**
 * Web · components/AppVersions.tsx
 * An app's versions by the day they were made. Each row opens its version:
 * a draft to go on writing, a released one to read.
 * Layer: web.
 */

import { developerPaths } from '@deservefirst/contracts';
import { Badge, BlockStack, Card, EmptyState, Icon, InlineStack, Link, Page, Text, useLocale, useTranslate } from '@deservefirst/ui';

import { formatMerchantDate } from '../app/format-merchant-date';
import { useReaderTime } from '../lib/reader-time';
import type { AppDetailDto, AppVersionDetailDto } from '../lib/types';

export interface AppVersionsProps {
  readonly orgId: string;
  readonly app: AppDetailDto;
  /** Members may look; writing a version is an admin's call. */
  readonly canManage: boolean;
}

/** Newest first, whatever order they came in. */
const byDay = (versions: readonly AppVersionDetailDto[], day: (at: string) => string) => {
  const days = new Map<string, AppVersionDetailDto[]>();
  const sorted = [...versions].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  for (const version of sorted) {
    const key = version.createdAt ? day(version.createdAt) : '';
    days.set(key, [...(days.get(key) ?? []), version]);
  }
  return [...days];
};

export function VersionBadge({ version }: { readonly version: AppVersionDetailDto }) {
  const t = useTranslate();
  if (version.status === 'draft') return <Badge tone="warning">{t('app.versions.draft')}</Badge>;
  return version.current ? <Badge tone="success">{t('app.versions.active')}</Badge> : null;
}

export function AppVersions({ orgId, app, canManage }: AppVersionsProps) {
  const t = useTranslate();
  const locale = useLocale();
  const time = useReaderTime();
  // On UTC until the reader's clock is known, so that the versions are there at once.
  const formatDate = (at: string) => time(at, { withTime: false }) ?? formatMerchantDate(at, locale) ?? '';

  return (
    <Page
      fullWidth
      title={t('app.overview.versions')}
      backAction={{ content: app.name, url: developerPaths.app(orgId, app.id) }}
      primaryAction={canManage ? { content: t('app.versions.new'), url: developerPaths.appVersionNew(orgId, app.id) } : undefined}
    >
      {app.versions.length === 0 ? (
        <Card padding="0">
          <EmptyState heading={t('app.versions.empty')} description={t('app.versions.none')} />
        </Card>
      ) : (
        <BlockStack gap="400">
          {byDay(app.versions, formatDate).map(([day, versions]) => (
            <BlockStack key={day} gap="200">
              <Text as="h2" variant="headingSm" tone="subdued">{day}</Text>
              <Card padding="0">
                <div className="dfd-rows">
                  {versions.map((version) => (
                    <div className="dfd-row" key={version.id}>
                      <div>
                        <InlineStack gap="200" blockAlign="center">
                          <Link url={developerPaths.appVersion(orgId, app.id, version.id)} removeUnderline>{version.name}</Link>
                          <VersionBadge version={version} />
                        </InlineStack>
                        {version.message || version.createdBy ? (
                          <Text as="p" tone="subdued" variant="bodySm">
                            {[version.createdBy, version.message].filter(Boolean).join(' · ')}
                          </Text>
                        ) : null}
                      </div>
                      <Icon name="chevron-right" size={16} />
                    </div>
                  ))}
                </div>
              </Card>
            </BlockStack>
          ))}
        </BlockStack>
      )}
    </Page>
  );
}
