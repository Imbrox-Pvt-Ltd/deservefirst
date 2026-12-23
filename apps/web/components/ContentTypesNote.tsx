'use client';

/**
 * Web · components/ContentTypesNote.tsx
 * What content types cannot do yet, said where they are made.
 *
 * Nothing on the storefront reads an entry, so somebody could define a type,
 * fill it in and wait for it to appear. Goes away with custom fields.
 * Layer: web.
 */

import { Banner, Box, Text, useTranslate } from '@deservefirst/ui';

export function ContentTypesNote({
  abovePage = false,
}: {
  /** Standing over a whole screen, so it brings the margin a card would give it. */
  readonly abovePage?: boolean;
}) {
  const t = useTranslate();
  const note = (
    <Banner tone="info">
      <Text as="p">{t('metaobjects.notShown')}</Text>
    </Banner>
  );
  return abovePage ? <Box paddingInline="500" paddingBlockStart="400">{note}</Box> : note;
}
