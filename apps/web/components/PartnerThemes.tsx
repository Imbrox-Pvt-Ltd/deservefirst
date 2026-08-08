'use client';

/**
 * Web · components/PartnerThemes.tsx
 * The themes a partner OFFERS — their listings, not a store's installed themes.
 *
 * These are two different things that share a word, and confusing them is the
 * likelier failure here than an empty page: `/store/{handle}/themes` is the
 * theme a merchant is running, edited inside their admin. This is the catalogue
 * a partner publishes and is paid for. Neither should ever resolve to the
 * other, so this page says which one it is out loud.
 *
 * Listing surface only. Packaging, review and versioning a theme for sale is a
 * pipeline, and a pipeline is a module — not a button bolted to a list (§4.6).
 * Layer: web.
 */

import { BlockStack, Box, Card, Page, Text } from '@deservefirst/ui';

export interface PartnerThemesProps {
  readonly partnerId: string;
}

export function PartnerThemes(_props: PartnerThemesProps) {
  return (
    <Page title="Themes" subtitle="Themes this organisation offers to merchants">
      <BlockStack gap="400">
        <Card>
          <Box padding="600">
            <BlockStack gap="300" inlineAlign="start">
              <Text as="h2" variant="headingMd">
                No theme listings
              </Text>
              <Text as="p" tone="subdued">
                Theme listing is not part of this install yet. Nothing has been
                submitted, and there is no review queue for it to sit in.
              </Text>
              <Text as="p" tone="subdued">
                This page is about the themes you sell. The theme a merchant is
                running lives in that store&rsquo;s own admin, under its Online store
                section, and is not managed from here.
              </Text>
            </BlockStack>
          </Box>
        </Card>
      </BlockStack>
    </Page>
  );
}
