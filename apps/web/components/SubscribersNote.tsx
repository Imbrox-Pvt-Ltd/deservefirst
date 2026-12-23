'use client';

/**
 * Web · components/SubscribersNote.tsx
 * Around the list of subscribers: an export that failed, and when the last one
 * was made and by whom. A file of people's addresses is worth knowing about.
 * Layer: web.
 */

import { Banner, Text, useTranslate } from '@deservefirst/ui';
import type { ReactNode } from 'react';

export function SubscribersNote({
  failed,
  exported,
  children,
}: {
  failed: boolean;
  exported: { readonly at: string; readonly by: string | null } | null;
  children: ReactNode;
}) {
  const t = useTranslate();
  return (
    <>
      {failed ? (
        <div style={{ padding: '16px 20px 0' }}>
          <Banner tone="critical">
            <Text as="p">{t('subscribers.export.failed')}</Text>
          </Banner>
        </div>
      ) : null}
      {children}
      {exported ? (
        <div style={{ padding: '0 20px 24px', textAlign: 'center', overflowWrap: 'anywhere' }}>
          <Text as="p" tone="subdued">
            {exported.by
              ? t('subscribers.exportedBy', { when: exported.at, who: exported.by })
              : t('subscribers.exported', { when: exported.at })}
          </Text>
        </div>
      ) : null}
    </>
  );
}
