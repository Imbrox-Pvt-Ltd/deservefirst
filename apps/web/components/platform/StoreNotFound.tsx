'use client';

/**
 * Web · components/platform/StoreNotFound.tsx
 * What an operator sees when no store has the id in the address.
 *
 * Drawn by the page, inside the console. The framework's own answer has no
 * navigation and is in English whoever is reading.
 * Layer: web.
 */

import { BlockStack, Card, Link, Page, Text, useTranslate } from '@deservefirst/ui';

export function StoreNotFound() {
  const t = useTranslate();
  return (
    <Page title={t('platform.refusal.storeNotFound')}>
      <Card>
        <BlockStack gap="200">
          <Text as="p">{t('platform.stores.notFound.body')}</Text>
          <Text as="p">
            <Link url="/platform/stores">{t('platform.stores.notFound.action')}</Link>
          </Text>
        </BlockStack>
      </Card>
    </Page>
  );
}
