'use client';

/**
 * Web · components/ProductsList.tsx
 * The products list, built from the ListScreen template. List state (search,
 * facet filters, sort, pagination, columns) lives in the URL via useListState
 * (§24.3 / §3.10) — this file is columns + facet choices + bulk archive.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import type { Connection, SavedView } from '@deservefirst/contracts';

import { archiveProduct } from '../app/actions/products';
import { formatMoney, type ProductDto } from '../lib/types';
import {
  Badge,
  Banner,
  ListScreen,
  Modal,
  Text,
  type ListColumn,
  useListState,
  useTranslate,
} from '@deservefirst/ui';

const STATUS_TONE: Record<string, 'success' | 'info' | undefined> = {
  active: 'success',
  draft: 'info',
  archived: undefined,
};

export function ProductsList({
  handle,
  connection,
  views,
}: {
  handle: string;
  connection: Connection<ProductDto>;
  views: readonly SavedView[];
}) {
  const t = useTranslate();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const state = useListState({
    searchParams: new URLSearchParams(searchParams.toString()),
    pathname,
    // `replace` for view tweaks so filter changes do not spam the back button;
    // `push` for real navigation. The hook decides which per action.
    navigate: (url, options) =>
      options.replace ? router.replace(url, { scroll: false }) : router.push(url),
  });

  const columns = useMemo<ListColumn<ProductDto>[]>(
    () => [
      {
        id: 'title',
        title: t('products.column.product'),
        sortable: true,
        render: (row) => (
          <Text as="span" variant="bodyMd" fontWeight="semibold">
            {row.title}
          </Text>
        ),
      },
      {
        id: 'status',
        title: t('products.column.status'),
        render: (row) => <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>,
      },
      {
        id: 'productType',
        title: t('products.filters.type'),
        render: (row) => row.productType ?? '—',
      },
      {
        id: 'vendor',
        title: t('products.filters.vendor'),
        sortable: true,
        render: (row) => row.vendor ?? '—',
      },
      {
        id: 'price',
        title: t('products.column.price'),
        sortable: true,
        // Formatted per the store's own currency, from the wire's exact string.
        render: (row) => formatMoney(row.price),
      },
    ],
    [t],
  );

  /**
   * What the confirmation is about, held here rather than in the URL.
   *
   * The list's own dialog state IS in the URL, and that was the bug: nothing
   * read it, so `Archive` set `?dialog=archive` and did nothing. A selection is
   * also not a destination — a shared link that reopens somebody else's
   * "archive these five" is not a link worth sharing.
   */
  const [pendingArchive, setPendingArchive] = useState<readonly ProductDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [archiving, startArchiving] = useTransition();
  const count = pendingArchive?.length ?? 0;

  const filterChoices = useMemo(() => {
    const types = Array.from(
      new Set(
        connection.nodes
          .map((node) => node.productType)
          .filter((value): value is string => Boolean(value)),
      ),
    );
    const vendors = Array.from(
      new Set(
        connection.nodes
          .map((node) => node.vendor)
          .filter((value): value is string => Boolean(value)),
      ),
    );

    const choices: {
      key: string;
      label: string;
      options: { label: string; value: string }[];
      onSelect: (value: string) => void;
    }[] = [
      {
        key: 'status',
        label: t('products.filters.status'),
        options: [
          { label: t('products.status.active'), value: 'active' },
          { label: t('products.status.draft'), value: 'draft' },
          { label: t('products.status.archived'), value: 'archived' },
        ],
        onSelect: (value: string) => state.setFilter({ field: 'status', operator: ':', value }),
      },
    ];

    if (types.length > 0) {
      choices.push({
        key: 'productType',
        label: t('products.filters.type'),
        options: types.map((value) => ({ label: value, value })),
        onSelect: (value: string) =>
          state.setFilter({ field: 'productType', operator: ':', value }),
      });
    }

    if (vendors.length > 0) {
      choices.push({
        key: 'vendor',
        label: t('products.filters.vendor'),
        options: vendors.map((value) => ({ label: value, value })),
        onSelect: (value: string) => state.setFilter({ field: 'vendor', operator: ':', value }),
      });
    }

    return choices;
  }, [connection.nodes, state]);

  return (
    <>
    {error ? (
      <Banner tone="critical" title={t('products.archive.failed.title')}>
        <Text as="p">{error}</Text>
      </Banner>
    ) : null}
    <ListScreen<ProductDto>
      title={t('products.title')}
      resourceName={{ singular: t('products.singular'), plural: t('products.plural') }}
      connection={connection}
      columns={columns}
      views={views}
      state={state}
      filterChoices={filterChoices}
      primaryAction={{
        label: t('products.add'),
        onAction: () => router.push(`/store/${handle}/products/new`),
      }}
      /**
       * Export and Import are GONE rather than disabled: both wrote a value
       * into the URL that nothing read. No route serves CSV. They can come back
       * the day one does.
       */
      bulkActions={[
        {
          id: 'archive',
          label: t('products.archive.action'),
          destructive: true,
          // The ids are captured here rather than re-read from the URL: the
          // dialog has to archive exactly what was selected when it opened.
          /**
           * The rows, not just their ids: archiving is a versioned write, and
           * the version has to be the one this screen actually read.
           */
          onAction: (ids) =>
            setPendingArchive(
              connection.nodes.filter((node) => ids.includes(node.id)),
            ),
        },
      ]}
      onRowClick={(row) => router.push(`/store/${handle}/products/${row.id}`)}
    />

      <Modal
        open={pendingArchive !== null}
        destructive
        title={
          count === 1
            ? t('products.archive.title.one')
            : t('products.archive.title.many', { count })
        }
        onClose={() => setPendingArchive(null)}
        secondaryAction={{ content: t('products.archive.cancel'), onAction: () => setPendingArchive(null) }}
        primaryAction={{
          content: archiving ? t('products.archive.pending') : t('products.archive.action'),
          loading: archiving,
          disabled: archiving,
          onAction: () =>
            startArchiving(async () => {
              const ids = pendingArchive ?? [];
              /**
               * One at a time, and the first failure stops the rest.
               *
               * There is no bulk endpoint, and firing them together would make
               * a partial failure impossible to describe: "three of five
               * archived, and not these two" needs to know which two.
               */
              for (const [index, product] of ids.entries()) {
                const result = await archiveProduct(handle, product.id, product.version);
                if (!result.ok) {
                  setError(
                    index === 0
                      ? (result.error ?? t('products.archive.failed'))
                      : t('products.archive.partial', {
                          done: index,
                          total: ids.length,
                          detail: result.error ?? t('products.archive.rest'),
                        }),
                  );
                  setPendingArchive(null);
                  return;
                }
              }
              setError(null);
              setPendingArchive(null);
              router.refresh();
            }),
        }}
      >
        <Text as="p">
          {count === 1 ? t('products.archive.body.one') : t('products.archive.body.many')}
        </Text>
      </Modal>
    </>
  );
}
