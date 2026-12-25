'use client';

/**
 * Web · components/partners/PartnerReferrals.tsx
 * The stores this organization opened, the ones it handed over included.
 * Layer: web.
 */

import { developerPaths, partnerPaths } from '@deservefirst/contracts';
import {
  Badge, Button, Card, EmptyState, IndexTable, InlineStack, Page, Text, useTranslate,
} from '@deservefirst/ui';

import type { PartnerReferralDto, RecordPage } from '../../lib/partner-records';
import { PageTurner } from './PageTurner';
import { useReaderTime } from '../../lib/reader-time';

export function PartnerReferrals({ partnerId, referrals, canSubmit, canCreate }: {
  readonly partnerId: string;
  readonly referrals: RecordPage<PartnerReferralDto>;
  readonly canSubmit: boolean;
  /** Whether this seat may open a store for a client. */
  readonly canCreate: boolean;
}) {
  const t = useTranslate();
  const time = useReaderTime();
  const standing = ({ storeStatus, transferredAt }: PartnerReferralDto) => {
    if (storeStatus === null) return { tone: undefined, key: 'partner.referral.gone' };
    if (storeStatus !== 'active') return { tone: undefined, key: 'partner.referral.closed' };
    return transferredAt
      ? { tone: 'success' as const, key: 'partner.referral.handedOver' }
      : { tone: 'info' as const, key: 'partner.referral.withYou' };
  };

  return (
    <Page title={t('nav.partner.referrals')} subtitle={t('partner.referrals.sub')}>
      <Card padding="0">
        {referrals.nodes.length === 0 ? (
          <EmptyState art="people" heading={t('partner.referrals.empty')} description={t('partner.referrals.empty.body')}>
            <InlineStack gap="200">
              {canSubmit ? <Button variant="primary" url={partnerPaths.leads(partnerId)}>{t('partner.referrals.submit')}</Button> : null}
              {canCreate ? (
                <Button url={developerPaths.stores(partnerId, 'client_transfer')}>{t('partner.referrals.create')}</Button>
              ) : null}
            </InlineStack>
          </EmptyState>
        ) : (
          <>
            <IndexTable
              resourceName={{ singular: t('partner.list.store'), plural: t('partner.list.store.plural') }}
              itemCount={referrals.nodes.length}
              total={referrals.totalCount === undefined ? undefined : String(referrals.totalCount)}
              selectable={false}
              headings={[
                { title: t('platform.column.store') },
                { title: t('platform.column.status') },
                { title: t('partner.referral.since') },
                { title: t('partner.referral.handed') },
              ]}
            >
              {referrals.nodes.map((entry, index) => {
                const { tone, key } = standing(entry);
                return (
                  <IndexTable.Row id={entry.id} key={entry.id} position={index}>
                    <IndexTable.Cell asHeader>
                      <Text as="span" breakWord>{entry.storeName ?? t('partnerStores.gone')}</Text>
                      {entry.storeHandle ? <Text as="p" variant="bodySm" tone="subdued" breakWord>{entry.storeHandle}</Text> : null}
                    </IndexTable.Cell>
                    <IndexTable.Cell><Badge tone={tone}>{t(key)}</Badge></IndexTable.Cell>
                    <IndexTable.Cell>{time(entry.referredAt, { withTime: false }) ?? ''}</IndexTable.Cell>
                    <IndexTable.Cell>{entry.transferredAt ? time(entry.transferredAt, { withTime: false }) ?? '' : '—'}</IndexTable.Cell>
                  </IndexTable.Row>
                );
              })}
            </IndexTable>
            <PageTurner pageInfo={referrals.pageInfo} />
          </>
        )}
      </Card>
    </Page>
  );
}
