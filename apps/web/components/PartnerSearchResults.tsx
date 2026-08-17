'use client';

/**
 * Web · components/PartnerSearchResults.tsx
 * What the partner top bar found.
 *
 * A destination rather than a dropdown: a result set is something people paste
 * into a message and come back to, and every other list on this platform keeps
 * its state in the URL for the same reason.
 *
 * Three empty states, because they are three different problems. "Type more"
 * is not "nothing found", and "nothing found" is not "you have nothing to
 * search" — a new organisation with no stores, apps or catalogs would otherwise
 * read the same as a typo.
 * Layer: web.
 */

import { Badge, BlockStack, Card, InlineStack, Link, Page, Text, useTranslate } from '@deservefirst/ui';

export interface PartnerSearchHitDto {
  readonly kind: 'store' | 'app' | 'catalog';
  readonly id: string;
  readonly label: string;
  readonly detail: string | null;
  readonly url: string;
}

export interface PartnerSearchResultsProps {
  readonly term: string;
  readonly tooShort: boolean;
  readonly hits: readonly PartnerSearchHitDto[];
  readonly minLength: number;
}

const KIND_LABEL: Record<PartnerSearchHitDto['kind'], string> = {
  store: 'Store',
  app: 'App',
  catalog: 'Catalog',
};

export function PartnerSearchResults({ term, tooShort, hits, minLength }: PartnerSearchResultsProps) {
  const t = useTranslate();

  return (
    <Page
      title={t('error.page.search')}
      subtitle={
        term ? t('page.search.results.sub', { term }) : t('page.partnerSearch.sub')
      }
    >
      <BlockStack gap="400">
        {tooShort ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                {term === '' ? 'Type to search' : 'Keep typing'}
              </Text>
              <Text as="p" tone="subdued">
                {/* One character matches most of everything, which is the whole
                    list with extra steps rather than a result. */}
                Searches run from {minLength} characters. This looks across the stores you work
                on, the apps you publish and the catalogs you offer.
              </Text>
            </BlockStack>
          </Card>
        ) : hits.length === 0 ? (
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                Nothing matches “{term}”
              </Text>
              <Text as="p" tone="subdued">
                This searches names and handles of your stores, apps and catalogs — not their
                contents.
              </Text>
            </BlockStack>
          </Card>
        ) : (
          <Card padding="0">
            <BlockStack gap="0">
              {hits.map((hit) => (
                <div key={`${hit.kind}:${hit.id}`} style={{ padding: '12px 16px', borderTop: '1px solid var(--df-border)' }}>
                  <InlineStack gap="300" blockAlign="center" align="space-between">
                    <BlockStack gap="50">
                      <Link url={hit.url} removeUnderline>
                        <Text as="span" fontWeight="medium">
                          {hit.label}
                        </Text>
                      </Link>
                      {hit.detail ? (
                        <Text as="span" tone="subdued" variant="bodySm">
                          {hit.detail}
                        </Text>
                      ) : null}
                    </BlockStack>
                    {/* Which kind of thing this is — two of them can share a name. */}
                    <Badge>{KIND_LABEL[hit.kind]}</Badge>
                  </InlineStack>
                </div>
              ))}
            </BlockStack>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
