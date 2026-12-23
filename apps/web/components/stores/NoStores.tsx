'use client';

/**
 * Web · components/stores/NoStores.tsx
 * Signed in, with nothing to open yet.
 *
 * A DESIGNED SCREEN, not an error. Somebody who has just created an account is
 * supposed to arrive here, and the reference makes it an empty state with one
 * action. Rendering the store picker with an empty list instead — which is what
 * happened before — shows "Choose a store" above nothing at all.
 *
 * An operator often has no store at all, and this is where sign-in leaves
 * them, so it also points to the screens they came for.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, Text, useTranslate } from '@deservefirst/ui';

export function NoStores({ operator = false }: { readonly operator?: boolean }) {
  const t = useTranslate();
  return (
    <Box padding="1200">
      <Box maxWidth="480px" width="100%">
        <Card padding="1000">
          <BlockStack gap="500" inlineAlign="center">
            <BlockStack gap="200">
              <Text as="h1" variant="headingXl" alignment="center">
                {t('stores.none.title')}
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
                {t('stores.none.body')}
              </Text>
            </BlockStack>

            <Button variant="primary" size="large" url="/create-store">
              {t('stores.none.create')}
            </Button>
            {operator ? <Button url="/platform">{t('stores.none.operator')}</Button> : null}
          </BlockStack>
        </Card>
      </Box>
    </Box>
  );
}
