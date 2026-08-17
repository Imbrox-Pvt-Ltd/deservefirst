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
        <Text as="p" tone="subdued" variant="bodySm">
          Metaobjects are content types you define yourself — an author, a size guide, a
          stockist. Defining one never migrates the database: the shape is data, so a new type
          is a row rather than a deployment.
        </Text>

        <Text as="p">
          {definitionCount === 0
            ? 'No content types are defined yet.'
            : definitionCount === 1
              ? '1 content type is defined.'
              : `${definitionCount} content types are defined.`}{' '}
          <Link url={`/store/${handle}/content/metaobjects`}>Manage content types</Link>
        </Text>

        <Text as="p" tone="subdued" variant="bodySm">
          {/**
            * Said plainly rather than implied by an absence: metafields on
            * products and customers are a separate surface and are not built,
            * and a merchant who came here for those should not have to guess.
            */}
          Metafield definitions for products, customers and orders are not part of this install
          yet — only metaobjects.
        </Text>
      </BlockStack>
    </SettingsCard>
  );
}
