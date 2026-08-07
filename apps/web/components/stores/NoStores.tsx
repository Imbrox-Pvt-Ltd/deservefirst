'use client';

/**
 * Web · components/stores/NoStores.tsx
 * Signed in, with nothing to open yet.
 *
 * A DESIGNED SCREEN, not an error. Somebody who has just created an account is
 * supposed to arrive here, and the reference makes it an empty state with one
 * action. Rendering the store picker with an empty list instead — which is what
 * happened before — shows "Choose a store" above nothing at all.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, Text } from '@deservefirst/ui';

export function NoStores() {
  return (
    <Box padding="1200">
      <Box maxWidth="480px" width="100%">
        <Card padding="1000">
          <BlockStack gap="500" inlineAlign="center">
            <BlockStack gap="200">
              <Text as="h1" variant="headingXl" alignment="center">
                Create your first store
              </Text>
              <Text as="p" variant="bodyMd" tone="subdued" alignment="center">
                Try out designs and products until you find what works. Nothing is public
                until you say so.
              </Text>
            </BlockStack>

            <Button variant="primary" size="large" url="/create-store">
              Create store
            </Button>
          </BlockStack>
        </Card>
      </Box>
    </Box>
  );
}
