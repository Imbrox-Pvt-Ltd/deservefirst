'use client';

/**
 * Web · components/SectionNotAvailable.tsx
 * What a screen shows when the platform has switched off the module behind it.
 *
 * Not an error and not an empty list: "no apps yet" to somebody who has apps
 * reads as loss. `NotForThisStore` says the same inside a store; this is for
 * the partner and developer screens, which belong to no store.
 * Layer: web.
 */

import { BlockStack, Box, Card, Page, Text, useTranslate } from '@deservefirst/ui';

export function SectionNotAvailable({
  titleKey,
}: {
  /** The screen's own name, as its menu row says it. */
  readonly titleKey: string;
}) {
  const t = useTranslate();
  const title = t(titleKey);
  return (
    <Page title={title}>
      <Card>
        <Box padding="600">
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">
              {t('access.off.title', { title })}
            </Text>
            <Text as="p" tone="subdued">
              {t('access.off.body')}
            </Text>
          </BlockStack>
        </Box>
      </Card>
    </Page>
  );
}
