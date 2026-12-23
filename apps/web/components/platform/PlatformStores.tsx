'use client';

/**
 * Web · components/platform/PlatformStores.tsx
 * Every store on the platform, through the shared list template.
 *
 * No suspend button on a row: stopping a shop is decided on its own page, with
 * its owner, domains and history in view.
 * Layer: web.
 */

import type { Connection } from '@deservefirst/contracts';
import { Badge, Link, ListScreen, Text, enumLabel } from '@deservefirst/ui';

import type { PlatformStoreDto, PlatformStoreStatus } from '../../lib/platform-tenancy';
import { useOperatorList } from './use-operator-list';

export const STORE_TONE: Record<PlatformStoreStatus, 'success' | 'critical' | undefined> = {
  active: 'success',
  paused: 'critical',
  closed: undefined,
};

export function PlatformStores({ connection }: { connection: Connection<PlatformStoreDto> }) {
  const { t, router, state, filterChoices } = useOperatorList('platform.storeStatus', [
    'active', 'paused', 'closed',
  ]);

  return (
    <ListScreen<PlatformStoreDto>
      title={t('platform.stores.title')}
      resourceName={{ singular: t('platform.stores.singular'), plural: t('platform.stores.plural') }}
      connection={connection}
      views={[]}
      state={state}
      filterChoices={filterChoices}
      rowHref={(row) => `/platform/stores/${row.id}`}
      onRowClick={(row) => router.push(`/platform/stores/${row.id}`)}
      columns={[
        {
          id: 'name',
          title: t('platform.column.store'),
          sortable: true,
          render: (row) => (
            <>
              {/* The row answers a mouse only. The link is for a keyboard, and
                  a press on it is not also a press on the row. */}
              <span onClick={(event) => event.stopPropagation()}>
                <Link url={`/platform/stores/${encodeURIComponent(row.id)}`}>{row.name}</Link>
              </span>
              <Text as="p" tone="subdued" variant="bodySm">{row.handle}</Text>
            </>
          ),
        },
        {
          id: 'organizationName',
          title: t('platform.column.organization'),
          render: (row) => row.organizationName ?? '—',
        },
        {
          id: 'status',
          title: t('platform.column.status'),
          render: (row) => (
            <Badge tone={STORE_TONE[row.status]}>{enumLabel(t, 'platform.storeStatus', row.status)}</Badge>
          ),
        },
        {
          id: 'createdAt',
          title: t('platform.column.created'),
          sortable: true,
          render: (row) => row.createdAt,
        },
      ]}
    />
  );
}
