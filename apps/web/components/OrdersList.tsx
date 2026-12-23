'use client';

/**
 * Web · components/OrdersList.tsx
 * The orders list, built from the ListScreen template.
 *
 * As with products, there is no filter, sort, pagination or column state here —
 * all of it lives in the URL and is read back through `useListState` (§24.3),
 * which is why this file is mostly a column definition.
 *
 * No primary action, deliberately. Every other list in the admin has one, and
 * the absence is the point: an order is a record of something a customer did,
 * and an "Add order" button would offer to write one nobody agreed to. Creating
 * an order on a merchant's behalf is a draft-order flow, which is its own thing.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import type { Connection, SavedView } from '@deservefirst/contracts';

import { formatMoney, type OrderDto } from '../lib/types';
import {
  Badge,
  BlockStack,
  Button,
  ListScreen,
  Text,
  type ListColumn,
  useListState,
  useTranslate,
} from '@deservefirst/ui';

/**
 * Tones chosen for what a merchant should DO, not for how the word sounds.
 *
 * `pending` is attention, not success: cash on delivery and bank transfer live
 * there, and money that has been promised is not money that has arrived.
 * Showing it green would tell somebody it was safe to ship.
 */
const PAYMENT_TONE: Record<string, 'success' | 'attention' | 'critical' | undefined> = {
  paid: 'success',
  pending: 'attention',
  unpaid: undefined,
  failed: 'critical',
};

const FULFILMENT_TONE: Record<string, 'success' | 'attention' | undefined> = {
  fulfilled: 'success',
  partial: 'attention',
  unfulfilled: undefined,
  cancelled: undefined,
};

/**
 * Status labels are KEYS now, not sentences.
 *
 * The map still exists because the API's value (`partial`) and the merchant's
 * word ("Partially fulfilled") are different things — it just no longer decides
 * what that word is in every language.
 */
const PAYMENT_LABEL: Record<string, string> = {
  paid: 'orders.payment.paid',
  pending: 'orders.payment.pending',
  unpaid: 'orders.payment.unpaid',
  failed: 'orders.payment.failed',
};

const FULFILMENT_LABEL: Record<string, string> = {
  fulfilled: 'orders.fulfilment.fulfilled',
  partial: 'orders.fulfilment.partial',
  unfulfilled: 'orders.fulfilment.unfulfilled',
  cancelled: 'orders.fulfilment.cancelled',
};

/** A date a merchant scans down a column, not a timestamp. */
function placedAt(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function OrdersList({
  handle,
  connection,
  views,
}: {
  handle: string;
  connection: Connection<OrderDto>;
  views: readonly SavedView[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const t = useTranslate();
  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    navigate: (url, options) =>
      options.replace ? router.replace(url, { scroll: false }) : router.push(url),
  });

  const columns = useMemo<ListColumn<OrderDto>[]>(
    () => [
      {
        id: 'reference',
        title: t('orders.column.reference'),
        sortable: true,
        render: (row) => (
          <Text as="span" variant="bodyMd" fontWeight="semibold">
            {row.reference}
          </Text>
        ),
      },
      {
        id: 'placedAt',
        title: t('orders.column.date'),
        sortable: true,
        render: (row) => placedAt(row.placedAt),
      },
      {
        id: 'email',
        title: t('orders.column.customer'),
        render: (row) => row.email || t('orders.column.empty'),
      },
      {
        id: 'total',
        title: t('orders.column.total'),
        sortable: true,
        render: (row) => formatMoney(row.total),
      },
      {
        /**
         * Payment and fulfilment are two columns, not one status.
         *
         * "Paid but not shipped" and "shipped but not paid" are both ordinary —
         * the second is what cash on delivery IS — and a single column would
         * make one of them unrepresentable.
         */
        id: 'paymentStatus',
        title: t('orders.column.payment'),
        render: (row) => (
          <Badge tone={PAYMENT_TONE[row.paymentStatus]}>
            {PAYMENT_LABEL[row.paymentStatus] ? t(PAYMENT_LABEL[row.paymentStatus]!) : row.paymentStatus}
          </Badge>
        ),
      },
      {
        id: 'fulfilmentStatus',
        title: t('orders.column.fulfilment'),
        render: (row) => (
          <Badge tone={FULFILMENT_TONE[row.fulfilmentStatus]}>
            {FULFILMENT_LABEL[row.fulfilmentStatus]
              ? t(FULFILMENT_LABEL[row.fulfilmentStatus]!)
              : row.fulfilmentStatus}
          </Badge>
        ),
      },
    ],
    [t],
  );

  /**
   * The two axes an order actually moves along, declared filterable on the
   * resource and offered separately for the reason the resource keeps them
   * apart: "paid but not shipped" and "shipped but not paid" are both normal,
   * and one combined status column would hide whichever the merchant is
   * looking for. §3.10.
   */
  const filterChoices = useMemo(
    () => [
      {
        key: 'paymentStatus',
        label: t('orders.filters.payment'),
        options: [
          { label: t('orders.filters.payment.paid'), value: 'paid' },
          { label: t('orders.filters.payment.pending'), value: 'pending' },
          { label: t('orders.filters.payment.unpaid'), value: 'unpaid' },
          { label: t('orders.filters.payment.failed'), value: 'failed' },
        ],
        onSelect: (value: string) =>
          state.setFilter({ field: 'paymentStatus', operator: ':', value }),
      },
      {
        key: 'fulfilmentStatus',
        label: t('orders.filters.fulfilment'),
        options: [
          { label: t('orders.filters.fulfilment.unfulfilled'), value: 'unfulfilled' },
          { label: t('orders.filters.fulfilment.partial'), value: 'partial' },
          { label: t('orders.filters.fulfilment.fulfilled'), value: 'fulfilled' },
          { label: t('orders.filters.fulfilment.cancelled'), value: 'cancelled' },
        ],
        onSelect: (value: string) =>
          state.setFilter({ field: 'fulfilmentStatus', operator: ':', value }),
      },
    ],
    [state, t],
  );

  /** Same rule as every other list: "none yet" and "none match" differ (§3.3.1). */
  const filtered = state.query.filters.length > 0 || state.query.text.trim() !== '';

  return (
    <ListScreen<OrderDto>
      title={t('orders.title')}
      resourceName={{ singular: t('orders.singular'), plural: t('orders.plural') }}
      connection={connection}
      columns={columns}
      views={views}
      state={state}
      filterChoices={filterChoices}
      emptyState={
        filtered ? (
          <BlockStack gap="200">
            <Text as="p" tone="subdued">
              {t('list.empty.filtered', { plural: t('orders.plural') })}
            </Text>
            <div>
              <Button size="slim" onClick={() => state.clearFilters()}>
                {t('list.filters.clear')}
              </Button>
            </div>
          </BlockStack>
        ) : (
          <Text as="p" tone="subdued">{t('list.empty', { plural: t('orders.plural') })}</Text>
        )
      }
      rowHref={(row) => `/store/${handle}/orders/${row.id}`}
      onRowClick={(row) => router.push(`/store/${handle}/orders/${row.id}`)}
    />
  );
}
