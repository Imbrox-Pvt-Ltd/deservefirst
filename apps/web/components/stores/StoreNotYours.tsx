'use client';

/**
 * Web · components/stores/StoreNotYours.tsx
 * Said in place of a store that this person cannot enter.
 *
 * The same words whether the store exists or not: which addresses are taken is
 * not for them to learn here.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, InlineStack, Text, useTranslate } from '@deservefirst/ui';

export function StoreNotYours({ handle }: { readonly handle: string }) {
  const t = useTranslate();
  return (
    <main>
      <Box padding="400">
        <Box maxWidth="480px" width="100%">
          <Card padding="600">
            <BlockStack gap="400">
              <Text as="h1" variant="headingLg">
                {t('store.notYours.title')}
              </Text>
              <Text as="p">{t('store.notYours.body', { handle })}</Text>
              <InlineStack>
                <Button url="/">{t('store.notYours.others')}</Button>
              </InlineStack>
            </BlockStack>
          </Card>
        </Box>
      </Box>
    </main>
  );
}
