'use client';

/**
 * Web · components/theme-editor/BrokenFiles.tsx
 * The files of a theme that cannot be shown, said before it is published.
 * Layer: web.
 */

import { Banner, BlockStack, Text, useTranslate } from '@deservefirst/ui';

export function BrokenFiles({ details }: { readonly details: readonly string[] }) {
  const t = useTranslate();
  return (
    <Banner tone="warning" title={t('themes.error.hasErrors')}>
      <BlockStack gap="150">
        <ul style={{ margin: 0, paddingInlineStart: 20 }}>
          {details.map((detail) => (
            <li key={detail}>
              <Text as="span" variant="bodySm" breakWord>
                {detail}
              </Text>
            </li>
          ))}
        </ul>
        <Text as="p">{t('themes.error.hasErrorsBody')}</Text>
      </BlockStack>
    </Banner>
  );
}
