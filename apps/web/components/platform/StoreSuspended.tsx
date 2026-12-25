'use client';

/**
 * Web · components/platform/StoreSuspended.tsx
 * What a merchant sees in place of a suspended store's admin.
 *
 * Says who to write to and not why: the operator's note is written for other
 * operators, and what the merchant is told is a message somebody sends them.
 * Layer: web.
 */

import { BlockStack, Box, Button, Card, Link, Text, useTranslate } from '@deservefirst/ui';

import { mailto } from '../../lib/mailto';

export function StoreSuspended({ name, support, hasOthers }: { name: string; support: string | null; hasOthers: boolean }) {
  const t = useTranslate();
  return (
    <Box padding="400">
      <Box maxWidth="480px" width="100%">
        <Card padding="1000">
          <BlockStack gap="500">
            <Text as="h1" variant="headingXl">{t('store.suspended.title', { name })}</Text>
            <Text as="p">{t(support ? 'store.suspended.body' : 'store.suspended.bodyNoAddress')}</Text>
            {support ? <Link url={mailto(support)}>{support}</Link> : null}
            {hasOthers ? <Button url="/">{t('store.suspended.others')}</Button> : null}
          </BlockStack>
        </Card>
      </Box>
    </Box>
  );
}
