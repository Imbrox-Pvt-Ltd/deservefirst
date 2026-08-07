'use client';

/**
 * Web · components/ProductsList.tsx
 * The products list, built from the ListScreen template. Note what is NOT here:
 * no filter state, no sort state, no pagination state, no column state. All of
 * it lives in the URL and is read back through useListState (§24.3), which is
 * why this file is mostly a column definition.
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
        title: 'Product',
        sortable: true,
        render: (row) => (
          <Text as="span" variant="bodyMd" fontWeight="semibold">
            {row.title}
          </Text>
        ),
      },
      {
        id: 'status',
        title: 'Status',
        render: (row) => <Badge tone={STATUS_TONE[row.status]}>{row.status}</Badge>,
      },
      {
        id: 'productType',
        title: 'Product type',
        render: (row) => row.productType ?? '—',
      },
      {
        id: 'vendor',
        title: 'Vendor',
        sortable: true,
        render: (row) => row.vendor ?? '—',
      },
      {
        id: 'price',
        title: 'Price',
        sortable: true,
        // Formatted per the store's own currency, from the wire's exact string.
        render: (row) => formatMoney(row.price),
      },
    ],
    [],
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

  return (
    <>
    {error ? (
      <Banner tone="critical" title="Could not archive">
        <Text as="p">{error}</Text>
      </Banner>
    ) : null}
    <ListScreen<ProductDto>
      title="Products"
      resourceName={{ singular: 'product', plural: 'products' }}
      connection={connection}
      columns={columns}
      views={views}
      state={state}
      primaryAction={{
        label: 'Add product',
        onAction: () => router.push(`/store/${handle}/products/new`),
      }}
      secondaryActions={[
        { label: 'Export', onAction: () => state.openDialog('export') },
        { label: 'Import', onAction: () => state.openDialog('import') },
      ]}
      bulkActions={[
        {
          id: 'edit',
          label: 'Bulk edit',
          // The generic bulk editor: one route serves every entity, parameterised
          // by which fields are editable.
          onAction: (ids) =>
            router.push(
              `/store/${handle}/bulk/product?resource_name=Product&edit=title,status,vendor&return_to=${encodeURIComponent(
                `${pathname}?${searchParams.toString()}`,
              )}&ids=${ids.join(',')}`,
            ),
        },
        {
          id: 'archive',
          label: 'Archive',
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
          count === 1 ? 'Archive this product?' : `Archive ${count} products?`
        }
        onClose={() => setPendingArchive(null)}
        secondaryAction={{ content: 'Cancel', onAction: () => setPendingArchive(null) }}
        primaryAction={{
          content: archiving ? 'Archiving…' : 'Archive',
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
                      ? (result.error ?? 'Could not archive.')
                      : `Archived ${index} of ${ids.length}. ${result.error ?? 'The rest were not archived.'}`,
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
          {count === 1
            ? 'An archived product is hidden from the storefront. It stays in the Archived view, and its status can be changed back.'
            : 'Archived products are hidden from the storefront. They stay in the Archived view, and their status can be changed back.'}
        </Text>
      </Modal>
    </>
  );
}
