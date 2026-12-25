'use client';

/**
 * Web · components/CatalogList.tsx
 * The catalogs an organisation offers.
 *
 * A table rather than a grid: a catalog is identified by its name and its
 * state, not by a picture, and the question this screen answers is "which of
 * these is live". Status leads for that reason.
 *
 * The tab lives in `status` in the URL, like every other list on the platform,
 * so a filtered view is a destination somebody can link to and return to.
 * Layer: web.
 */

import { Badge, BlockStack, Card, IndexFilters, IndexTable, Link, Page, Text, useTranslate } from '@deservefirst/ui';
import { developerPaths } from '@deservefirst/contracts';
import { useRouter } from 'next/navigation';

import type { CatalogDto } from '../lib/types';
import { useStoreTime } from './StoreTime';

export interface CatalogListProps {
  readonly orgId: string;
  readonly catalogs: readonly CatalogDto[];
  readonly status: 'all' | 'draft' | 'published' | 'archived';
  /** True when this seat may create and change catalogs. */
  readonly canManage: boolean;
}

const TABS = [
  { id: 'all', labelKey: 'catalogs.views.all' },
  { id: 'draft', labelKey: 'catalogs.views.draft' },
  { id: 'published', labelKey: 'catalogs.views.published' },
  { id: 'archived', labelKey: 'catalogs.views.archived' },
] as const;

const TONE: Record<CatalogDto['status'], 'success' | 'info' | undefined> = {
  published: 'success',
  draft: 'info',
  archived: undefined,
};

export function CatalogList({ orgId, catalogs, status, canManage }: CatalogListProps) {
  const t = useTranslate();
  const when = useStoreTime();
  const router = useRouter();
  const selected = Math.max(0, TABS.findIndex((tab) => tab.id === status));

  return (
    <Page
      title={t('nav.developer.catalogs')}
      subtitle={t('page.catalogs.sub')}
      primaryAction={
        canManage
          ? { content: 'Create catalog', url: developerPaths.catalogNew(orgId) }
          : undefined
      }
    >
      <BlockStack gap="400">
        {/**
         * `IndexFilters` rather than a row of buttons: its picker is a menu of
         * choices, so arrow keys move between the views and a screen reader
         * announces which one is chosen.
         */}
        <IndexFilters
          tabs={TABS.map((tab) => ({ id: tab.id, content: t(tab.labelKey) }))}
          selected={selected}
          onSelect={(index: number) => {
            const next = TABS[index]!.id;
            router.push(
              next === 'all'
                ? developerPaths.catalogs(orgId)
                : `${developerPaths.catalogs(orgId)}?status=${next}`,
            );
          }}
        />

        {catalogs.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {status === 'all' ? 'No catalogs yet' : `No ${status} catalogs`}
              </Text>
              <Text as="p" tone="subdued">
                {status === 'all'
                  ? 'A catalog is a set of products you package for the merchants you work with — built once, offered to as many of them as you like.'
                  : 'Nothing is in this state. The other tabs may have what you are looking for.'}
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <Card padding="0">
            <IndexTable
              resourceName={{ singular: 'catalog', plural: 'catalogs' }}
              itemCount={catalogs.length}
              headings={[
                { title: t('catalog.field.name') },
                { title: t('products.column.status') },
                { title: t('menus.column.handle') },
                { title: t('catalog.column.updated') },
              ]}
            >
              {catalogs.map((catalog, index) => (
                <IndexTable.Row id={catalog.id} key={catalog.id} position={index}>
                  <IndexTable.Cell>
                    <Link url={developerPaths.catalog(orgId, catalog.id)} removeUnderline>
                      <Text as="span" fontWeight="medium">
                        {catalog.name}
                      </Text>
                    </Link>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Badge tone={TONE[catalog.status]}>
                      {t(`catalogs.status.${catalog.status}`)}
                    </Badge>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued">
                      {catalog.handle}
                    </Text>
                  </IndexTable.Cell>
                  <IndexTable.Cell>
                    <Text as="span" tone="subdued">
                      {when(catalog.updatedAt)}
                    </Text>
                  </IndexTable.Cell>
                </IndexTable.Row>
              ))}
            </IndexTable>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
