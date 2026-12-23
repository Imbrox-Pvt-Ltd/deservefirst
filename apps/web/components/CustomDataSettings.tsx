'use client';

/**
 * Web · components/CustomDataSettings.tsx
 * The hub for custom fields: metafield and metaobject definitions.
 *
 * The reference puts this in Settings and the definitions themselves under
 * Content, and both are true of this platform — the content module has shipped
 * metaobject definitions with their own screens since it was built. The section
 * still claimed "not part of this install", which pointed merchants away from a
 * feature they already had.
 *
 * A signpost, not a second editor. Building a rival definitions screen here
 * would be two ways into the same rows, and the two would drift.
 * Layer: web.
 */

import { BlockStack, Link, SettingsCard, Text, useTranslate } from '@deservefirst/ui';

import { ContentTypesNote } from './ContentTypesNote';

export function CustomDataSettings({
  handle,
  definitionCount,
}: {
  readonly handle: string;
  readonly definitionCount: number;
}) {
  const t = useTranslate();

  return (
    <SettingsCard title={t('page.customData')}>
      <BlockStack gap="300">
        <ContentTypesNote />
        <Text as="p" tone="subdued" variant="bodySm">
          {t('settings.customData.lead')}
        </Text>

        <Text as="p">
          {definitionCount === 0
            ? t('settings.customData.none')
            : definitionCount === 1
              ? t('settings.customData.one')
              : t('settings.customData.many', { count: definitionCount })}{' '}
          <Link url={`/store/${handle}/content/metaobjects`}>{t('settings.customData.manage')}</Link>
        </Text>
      </BlockStack>
    </SettingsCard>
  );
}
