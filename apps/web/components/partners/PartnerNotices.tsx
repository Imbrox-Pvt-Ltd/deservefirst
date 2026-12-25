'use client';

/**
 * Web · components/partners/PartnerNotices.tsx
 * What others decided about this organization's leads, apps, ads and stores.
 * Each line leads to where the thing itself is.
 * Layer: web.
 */

import { partnerPaths, developerPaths } from '@deservefirst/contracts';
import { Card, EmptyState, enumLabel, Link, Page, Text, useLocale, useTranslate } from '@deservefirst/ui';

import { formatMerchantDate } from '../../app/format-merchant-date';
import type { PartnerNoticeDto, RecordPage } from '../../lib/partner-records';
import { PageTurner } from './PageTurner';

function whereOf(partnerId: string, { kind, appId }: PartnerNoticeDto): string {
  if (appId) return partnerPaths.appOverview(partnerId, appId);
  if (kind.startsWith('lead-')) return partnerPaths.leads(partnerId);
  if (kind.startsWith('campaign-')) return partnerPaths.ads(partnerId);
  return developerPaths.stores(partnerId, 'collaborations');
}

export function PartnerNotices({ partnerId, notices }: {
  readonly partnerId: string;
  readonly notices: RecordPage<PartnerNoticeDto>;
}) {
  const t = useTranslate();
  const locale = useLocale();
  if (notices.nodes.length === 0 && !notices.pageInfo.hasPreviousPage) {
    return (
      <Page windowTitle={t('chrome.notifications')}>
        <h1 className="df-visually-hidden">{t('chrome.notifications')}</h1>
        <EmptyState art="inbox" heading={t('partner.notices.empty')} description={t('partner.notices.empty.body')} />
      </Page>
    );
  }
  return (
    <Page narrowWidth title={t('chrome.notifications')}>
      <Card padding="0">
        <ul className="dfp-notices">
          {notices.nodes.map((notice) => (
            <li key={`${notice.kind}-${notice.id}`}>
              <div>
                <Text as="p" breakWord>
                  <Link url={whereOf(partnerId, notice)}>
                    {enumLabel(t, 'partner.notice', notice.kind)}
                  </Link>
                  {' '}
                  {notice.subject}
                  {notice.scope ? ` (${notice.scope})` : ''}
                </Text>
                {notice.detail ? <Text as="p" variant="bodySm" tone="subdued" breakWord>{notice.detail}</Text> : null}
              </div>
              <time dateTime={notice.at}>
                <Text as="span" variant="bodySm" tone="subdued">
                  {formatMerchantDate(notice.at, locale, { withTime: true }) ?? ''}
                </Text>
              </time>
            </li>
          ))}
        </ul>
        <PageTurner pageInfo={notices.pageInfo} />
      </Card>
    </Page>
  );
}
