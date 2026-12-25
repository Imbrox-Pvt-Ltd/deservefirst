'use client';

/**
 * Web · components/partners/PartnerAppOverview.tsx
 * One app from the side that sells it: whether it is out, its place in the
 * admin of a store, and what happened to it last.
 * Layer: web.
 */

import { developerPaths, partnerPaths } from '@deservefirst/contracts';
import {
  Badge, Banner, BlockStack, Button, Card, EmptyState, IndexTable, Link, Page, Text, themeMeta, useLocale,
  useTranslate,
} from '@deservefirst/ui';

import { formatMerchantDate } from '../../app/format-merchant-date';
import type { AppHistoryDto, PartnerAppAboutDto } from '../../lib/partner-records';
import { HappeningWords } from './AppHappenings';

const TONE = { draft: undefined, published: 'success', suspended: 'critical' } as const;

export function PartnerAppOverview({ partnerId, app, latest, builds }: {
  readonly partnerId: string;
  readonly app: PartnerAppAboutDto;
  /** The newest few; null when they could not be read. */
  readonly latest: readonly AppHistoryDto[] | null;
  /** Whether the Dev Dashboard's own screens are switched on. */
  readonly builds: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();

  return (
    <Page title={app.name} titleMetadata={<Badge tone={TONE[app.status]}>{t(`apps.status.${app.status}`)}</Badge>}>
      <BlockStack gap="500">
        {app.status === 'suspended' ? (
          <Banner tone="critical" title={t('partner.appOverview.stopped', { brand: themeMeta.platformName })}>
            <Text as="p" breakWord>{app.suspendedReason ?? ''}</Text>
          </Banner>
        ) : null}
        {builds ? (
          <Banner tone="info" title={t('partner.appOverview.dev')}>
            <Text as="p">
              {t('partner.appOverview.dev.body')}{' '}
              <Link url={developerPaths.app(partnerId, app.id)}>{t('partner.appOverview.dev.link')}</Link>
            </Text>
          </Banner>
        ) : null}

        <Card>
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">
              {t(app.status === 'draft' ? 'partner.appOverview.ready' : 'nav.partner.app.distribution')}
            </Text>
            <Text as="p" tone="subdued">
              {t(app.status === 'draft' ? 'partner.appOverview.ready.body' : `partner.appOverview.out.${app.distribution}`)}
            </Text>
            <Button variant={app.status === 'draft' ? 'primary' : undefined} url={partnerPaths.appDistribution(partnerId, app.id)}>
              {t(app.status === 'draft' ? 'partner.appOverview.choose' : 'partner.appOverview.manage')}
            </Button>
          </BlockStack>
        </Card>

        <Card>
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">{t('partner.appOverview.inAdmin')}</Text>
            <Text as="p" tone="subdued">{t('partner.appOverview.inAdmin.body')}</Text>
            <Button url={partnerPaths.appNavigation(partnerId, app.id)}>{t('partner.appOverview.navigation')}</Button>
          </BlockStack>
        </Card>

        <Card
          padding="0"
          title={t('partner.appOverview.latest')}
          actions={<Button url={partnerPaths.appHistory(partnerId, app.id)}>{t('partner.appOverview.all')}</Button>}
        >
          {latest && latest.length > 0 ? (
            <IndexTable
              resourceName={{ singular: t('partner.appHistory.one'), plural: t('partner.appHistory.many') }}
              itemCount={latest.length}
              selectable={false}
              headings={[{ title: t('partner.appHistory.column.event') }, { title: t('partner.appHistory.column.when') }]}
            >
              {latest.map((event, index) => (
                <IndexTable.Row id={event.id} key={event.id} position={index}>
                  <IndexTable.Cell asHeader><HappeningWords event={event} /></IndexTable.Cell>
                  <IndexTable.Cell>{formatMerchantDate(event.at, locale, { withTime: true }) ?? ''}</IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          ) : latest ? (
            <EmptyState heading={t('partner.appHistory.empty')} description={t('partner.appHistory.empty.body')} />
          ) : (
            <EmptyState heading={t('partner.appHistory.unread')} description={t('error.hint.temporary')} />
          )}
        </Card>
      </BlockStack>
    </Page>
  );
}
