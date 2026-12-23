'use client';

/**
 * Web · components/NotForThisStore.tsx
 * What a direct address shows when the store does not have the module behind it.
 *
 * Not an error and not a 404: the page exists, the link was good, and nothing
 * is lost. It says so, and gives a way on.
 * Layer: web.
 */

import { storePaths, type UnavailableScreen } from '@deservefirst/contracts';
import { BlockStack, Box, Button, Card, Page, Text, useTranslate } from '@deservefirst/ui';

export function NotForThisStore({
  handle,
  screen,
  onHome,
}: {
  readonly handle: string;
  readonly screen: UnavailableScreen;
  readonly onHome: (path: string) => void;
}) {
  const t = useTranslate();
  const title = screen.labelKey ? t(screen.labelKey) : screen.label;

  return (
    <Page title={title ?? undefined}>
      <Card>
        <Box padding="600">
          <BlockStack gap="300" inlineAlign="start">
            <Text as="h2" variant="headingMd">
              {t('access.notHere.title', { title: title ?? t('access.notHere.untitled') })}
            </Text>
            <Text as="p" tone="subdued">
              {t('access.notHere.body')}
            </Text>
            <Button onClick={() => onHome(storePaths.root(handle))}>{t('access.notHere.home')}</Button>
          </BlockStack>
        </Box>
      </Card>
    </Page>
  );
}
