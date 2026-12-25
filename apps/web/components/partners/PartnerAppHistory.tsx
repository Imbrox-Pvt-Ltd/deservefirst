'use client';

/**
 * Web · components/partners/PartnerAppHistory.tsx
 * Everything that happened to one app, to be searched by store and narrowed by kind.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { APP_HISTORY_KINDS } from '@deservefirst/contracts';
import { enumLabel, ListScreen, Text, useListState, useLocale, useTranslate } from '@deservefirst/ui';

import { formatMerchantDate } from '../../app/format-merchant-date';
import type { AppHistoryDto, RecordPage } from '../../lib/partner-records';

export function PartnerAppHistory({ events }: { readonly events: RecordPage<AppHistoryDto> }) {
  const t = useTranslate();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, options) => (options.replace ? router.replace(url, { scroll: false }) : router.push(url)),
  });

  return (
    <ListScreen<AppHistoryDto>
      title={t('nav.partner.app.history')}
      resourceName={{ singular: t('partner.appHistory.one'), plural: t('partner.appHistory.many') }}
      connection={events}
      views={[]}
      state={state}
      filterChoices={[{
        key: 'kind',
        label: t('partner.appHistory.column.event'),
        options: APP_HISTORY_KINDS.map((value) => ({ value, label: enumLabel(t, 'partner.appHistory.kind', value) })),
        onSelect: (value) => state.setFilter({ field: 'kind', operator: ':', value }),
      }]}
      defaultSort={{ field: 'at', direction: 'desc' }}
      columns={[
        {
          id: 'kind',
          title: t('partner.appHistory.column.event'),
          render: (event) => <Text as="span">{enumLabel(t, 'partner.appHistory.kind', event.kind)}</Text>,
        },
        {
          id: 'store',
          title: t('platform.column.store'),
          lines: 'all',
          render: (event) => (event.storeId ? (
            <>
              <Text as="span" breakWord>{event.storeName ?? t('partnerStores.gone')}</Text>
              {event.storeHandle ? <Text as="p" tone="subdued" variant="bodySm" breakWord>{event.storeHandle}</Text> : null}
            </>
          ) : '—'),
        },
        {
          id: 'detail',
          title: t('partner.appHistory.column.detail'),
          lines: 'all',
          render: (event) => <Text as="span" breakWord>{event.detail ?? '—'}</Text>,
        },
        {
          id: 'at',
          title: t('partner.appHistory.column.when'),
          render: (event) => formatMerchantDate(event.at, locale, { withTime: true }) ?? '',
        },
      ]}
    />
  );
}
