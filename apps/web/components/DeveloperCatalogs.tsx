'use client';

/**
 * Web · components/DeveloperCatalogs.tsx
 * Catalogs, and an honest account of why there are none.
 *
 * The reference keeps a Catalogs surface on this dashboard and `developerPaths`
 * has named the URL for as long as the contract has existed. Nothing implements
 * it. This says so plainly instead of leaving the row to 404 (R5) or drawing a
 * list of nothing that reads as "your catalogs were lost".
 * Layer: web.
 */

import { BlockStack, Card, EmptyState, Page } from '@deservefirst/ui';

export interface DeveloperCatalogsProps {
  readonly orgId: string;
}

export function DeveloperCatalogs(_props: DeveloperCatalogsProps) {
  return (
    <Page title="Catalogs" subtitle="Product catalogs this organisation publishes">
      <BlockStack gap="400">
        <Card padding="0">
          <EmptyState
            art="layout"
            heading="Catalogs are not part of this install"
            description="A catalog is a set of products offered to particular buyers at particular prices — the B2B surface a partner curates for the merchants they work with."
            detail="No module in this install provides them, so there is nothing to list and nothing to create. The address exists because the platform's URL contract has always named it; the product behind it has not been built."
          />
        </Card>
      </BlockStack>
    </Page>
  );
}
