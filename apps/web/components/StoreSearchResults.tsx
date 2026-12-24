'use client';

/**
 * Web · components/StoreSearchResults.tsx
 * The store search page: one card for each kind of record that matched.
 *
 * A list that failed says so. Shown as "nothing found" it would be a wrong
 * answer rather than a missing one.
 * Layer: web.
 */

import { BlockStack, Card, Link, Page, Text, useTranslate } from '@deservefirst/ui';

import type { SearchGroup } from '../lib/store-lookup';

export function StoreSearchResults({
  term,
  groups,
}: {
  readonly term: string;
  readonly groups: readonly SearchGroup[];
}) {
  const t = useTranslate();
  const shown = groups.filter((group) => group.failed || group.hits.length > 0);

  return (
    <Page
      title={t('error.page.search')}
      subtitle={term ? t('page.search.results.sub', { term }) : undefined}
    >
      <BlockStack gap="400">
        {shown.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              {term ? (
                <Text as="h2" variant="headingMd">
                  {t('search.none.title', { term })}
                </Text>
              ) : null}
              <Text as="p" tone="subdued">
                {t(term ? 'search.none.body' : 'search.start')}
              </Text>
            </BlockStack>
          </Card>
        ) : null}
        {shown.map((group) => (
          <Card key={group.id} title={t(group.labelKey)}>
            <BlockStack gap="200">
              {group.failed ? (
                <Text as="p" tone="critical">
                  {t('search.failed')}
                </Text>
              ) : null}
              {group.hits.map((hit) => (
                <Link key={hit.id} url={hit.url} removeUnderline>
                  {hit.title}
                </Link>
              ))}
              {group.moreUrl ? <Link url={group.moreUrl}>{t('search.seeAll')}</Link> : null}
            </BlockStack>
          </Card>
        ))}
      </BlockStack>
    </Page>
  );
}
