'use client';

/**
 * Web · components/partners/AppHappenings.tsx
 * The sentence for one event of an app's history, for its list and its overview.
 * Layer: web.
 */

import { Text, enumLabel, useTranslate } from '@deservefirst/ui';

import type { AppHistoryDto } from '../../lib/partner-records';

export function HappeningWords({ event }: { readonly event: AppHistoryDto }) {
  const t = useTranslate();
  const about = event.storeId ? event.storeName ?? t('partnerStores.gone') : event.detail;
  return (
    <>
      <Text as="span">{enumLabel(t, 'partner.appHistory.kind', event.kind)}</Text>
      {about ? <Text as="p" variant="bodySm" tone="subdued" breakWord>{about}</Text> : null}
    </>
  );
}
