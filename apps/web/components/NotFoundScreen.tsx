'use client';

/**
 * Web · components/NotFoundScreen.tsx
 * What stands in for the framework's own English page.
 *
 * It does not say whether the thing exists for somebody else: a store or a
 * record that is not yours and one that was never there read the same.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, Text, useTranslate } from '@deservefirst/ui';

export function NotFoundScreen() {
  const t = useTranslate();
  return (
    <Box padding="400">
      <Box maxWidth="480px" width="100%">
        <Card padding="1000">
          <BlockStack gap="500">
            <Text as="h1" variant="headingXl">{t('notFound.title')}</Text>
            <Text as="p">{t('notFound.body')}</Text>
            <Button url="/">{t('notFound.home')}</Button>
          </BlockStack>
        </Card>
      </Box>
    </Box>
  );
}
