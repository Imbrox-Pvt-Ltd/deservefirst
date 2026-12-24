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

import { storePaths, type Connection, type SavedView } from '@deservefirst/contracts';

import { archiveProduct } from '../app/actions/products';
import { formatMoney, type ProductDto } from '../lib/types';
import {
  Badge,
  Banner,
  enumLabel,
  ListScreen,
  Modal,
  Text,
  useListState,
  useTranslate,
  type ListColumn,
} from '@deservefirst/ui';

const STATUS_TONE: Record<string, 'success' | 'info' | undefined> = {
  active: 'success',
  draft: 'info',
  archived: undefined,
};

export function ProductsList({
  handle,
  connection,
  facets,
  views,
}: {
  handle: string;
  connection: Connection<ProductDto>;
  /**
   * The store's filter values, keyed by field (**B28-STD-003**).
   *
   * Supplied by the page from `/catalog/products/facets` rather than computed
   * here, because this component only ever sees one page of rows and a chooser
   * built from those is a chooser that changes as you use it. Defaulted to
   * empty so a facets call that failed costs filters, not the whole screen.
   */
  facets?: Record<string, readonly string[]>;
  views: readonly SavedView[];
}) {
  const facetValues = facets ?? {};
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
  }, views);

  /**
   * An enum value's label is a key; a merchant's own vendor name is not.
   *
   * `products.status.active` is ours to translate. "Hydrogen Vendor" is a name
   * the merchant typed, and running it through `t()` would either return it
   * unchanged or, worse, hit a key by accident — which is why the
   * `productType` and `vendor` choosers below deliberately do NOT come through
   * here (**B67-003**).
   *
   * Hoisted out of `filterChoices` (**B82-019**). It lived inside that memo,
   * so the STATUS COLUMN — eighty lines up, in a different memo, printing the
   * same three words — could not reach it and printed `active` / `draft` /
   * `archived` raw, directly beside chips this function had already
   * translated. One definition, both readers, and the key-equals-value
   * fallback now lives in `enumLabel` where the other screens can reach it.
   */
  const statusLabel = (value: string) => enumLabel(t, 'products.status', value);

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
        render: (row) => <Badge tone={STATUS_TONE[row.status]}>{statusLabel(row.status)}</Badge>,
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

  /**
   * The filter chooser, built from the STORE's values (**B28-STD-003**).
   *
   * `facets` comes from `/catalog/products/facets`, which answers for the whole
   * store and ignores the current filter. It used to be derived from
   * `connection.nodes` — one page of an already-filtered list — and that failed
   * twice over: a vendor on page three was unreachable, and picking a vendor
   * left that vendor as the only option, so switching meant clearing first.
   *
   * `status` is an enum, so its values arrive declared rather than discovered,
   * and a status with no products is still offered — a merchant looking for
   * "why is nothing archived" needs to be able to ask.
   */
  const filterChoices = useMemo(() => {
    const values = (field: string) => facetValues[field] ?? [];

    const declared: {
      key: string;
      label: string;
      options: { label: string; value: string }[];
      onSelect: (value: string) => void;
    }[] = [
      {
        key: 'status',
        label: t('products.filters.status'),
        options: values('status').map((value) => ({ label: statusLabel(value), value })),
      },
      {
        key: 'productType',
        label: t('products.filters.type'),
        options: values('productType').map((value) => ({ label: value, value })),
      },
      {
        key: 'vendor',
        label: t('products.filters.vendor'),
        options: values('vendor').map((value) => ({ label: value, value })),
      },
    ].map((choice) => ({
      ...choice,
      onSelect: (value: string) =>
        state.setFilter({ field: choice.key, operator: ':', value }),
    }));

    // A facet the store has no values for is not shown at all, rather than
    // shown empty — an open dropdown with nothing in it reads as broken.
    return declared.filter((choice) => choice.options.length > 0);
  }, [facetValues, state, t]);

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
        onAction: () => router.push(storePaths.productNew(handle)),
      }}
      /**
       * Import is back (**B17-009**).
       *
       * It was removed in an earlier batch with the note "no route serves CSV.
       * They can come back the day one does" — a control that wrote a value
       * into the URL and did nothing. `POST /catalog/products/import` is that
       * route, and the screen it opens shows a per-row report rather than a
       * spinner and a hope.
       *
       * **Export is still gone.** Nothing serves a CSV out yet, and putting the
       * pair back because they look like a pair is how the dead half returns.
       */
      secondaryActions={[
        {
          label: t('products.import'),
          onAction: () => router.push(`/store/${handle}/products/import`),
        },
      ]}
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
      rowHref={(row) => `/store/${handle}/products/${row.id}`}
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
