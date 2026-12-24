'use client';

/**
 * Web · components/account/AccessReviewNotice.tsx
 * People or apps are paused until the owner of the account looks at them.
 * Layer: web.
 */

import { Banner, Link, Text, useTranslate } from '@deservefirst/ui';

export function AccessReviewNotice() {
  const t = useTranslate();
  return (
    <Banner tone="warning" title={t('access.review.notice')}>
      <Text as="p">{t('access.review.notice.body')}</Text>
      <Link url="/account/access">{t('access.review.open')}</Link>
    </Banner>
  );
}
