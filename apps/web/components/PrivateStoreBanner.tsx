'use client';

/**
 * Web · components/PrivateStoreBanner.tsx
 * Says that nobody can visit the store without its password, and leads to
 * where that is changed. Draws nothing for an open store.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';
import { Banner, BlockStack, Button, InlineStack, Text, useTranslate } from '@deservefirst/ui';

import type { StoreAccessDto } from '../lib/store-access';

export function PrivateStoreBanner({
  handle,
  access,
  canManage,
}: {
  readonly handle: string;
  readonly access: StoreAccessDto | null;
  /** A link to a screen that would refuse them helps nobody. */
  readonly canManage: boolean;
}) {
  const t = useTranslate();
  if (access?.state !== 'private') return null;

  return (
    <Banner tone="info" title={t('access.banner.title')}>
      <BlockStack gap="300">
        <Text as="p">
          {t(access.hasPassword ? 'access.banner.password' : 'access.banner.noPassword')}
        </Text>
        {canManage ? (
          <InlineStack>
            <Button size="slim" url={`${storePaths.preferences(handle)}#store-access`}>
              {t('access.banner.manage')}
            </Button>
          </InlineStack>
        ) : null}
      </BlockStack>
    </Banner>
  );
}
