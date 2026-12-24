'use client';

/**
 * Web · components/NotFoundScreen.tsx
 * What stands in for the framework's own English page.
 *
 * It does not say whether the thing exists for somebody else: a store or a
 * record that is not yours and one that was never there read the same.
 *
 * Two of them: a frame that is already drawn has a main region and gives the
 * tab its title, and outside one the screen brings both.
 * Layer: web.
 */

import { BlockStack, Button, Card, InlineStack, Page, Text, useTranslate } from '@deservefirst/ui';

import { StandaloneMain } from './StandaloneMain';

export function NotFoundInFrame() {
  const t = useTranslate();
  return (
    <Page narrowWidth title={t('notFound.title')}>
      <Card>
        <BlockStack gap="400">
          <Text as="p">{t('notFound.body')}</Text>
          <InlineStack>
            <Button url="/">{t('notFound.home')}</Button>
          </InlineStack>
        </BlockStack>
      </Card>
    </Page>
  );
}

export function NotFoundScreen() {
  return (
    <StandaloneMain titleKey="notFound.title">
      <NotFoundInFrame />
    </StandaloneMain>
  );
}
