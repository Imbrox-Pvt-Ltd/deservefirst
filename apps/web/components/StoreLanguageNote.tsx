'use client';

/**
 * Web · components/StoreLanguageNote.tsx
 * The language a new store speaks to its readers, and where to change it.
 *
 * It was taken from the person who opened the store, which is a guess. Said
 * until the store opens, while nobody has read it yet.
 * Layer: web.
 */

import { settingsPaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import { useLanguageName } from './LanguageNames';

export function StoreLanguageNote({ handle, language, canManage }: {
  readonly handle: string;
  readonly language: string;
  /** Without it the change would be refused, so only the language is said. */
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  const name = useLanguageName()(language);

  return (
    <Banner tone="info" title={t('storeLanguage.title', { language: name })}>
      <BlockStack gap="300">
        <Text as="p">{t('storeLanguage.body')}</Text>
        {canManage ? (
          <InlineStack>
            <Button size="slim" url={settingsPaths.section(handle, 'languages')}>
              {t('storeLanguage.change')}
            </Button>
          </InlineStack>
        ) : null}
      </BlockStack>
    </Banner>
  );
}
