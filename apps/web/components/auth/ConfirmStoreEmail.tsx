'use client';

/**
 * Web · components/auth/ConfirmStoreEmail.tsx
 * Asks the holder of an address whether a store may write to them there.
 * Layer: web.
 */

import { AuthShell, Banner, BlockStack, Button, Text, useTranslate } from '@deservefirst/ui';
import { useState } from 'react';

import { storeEmailLink, type StoreEmailFound, type StoreEmailLink } from '../../app/actions/confirm-store-email';
import { useFormWork } from '../platform/use-form-work';

export function ConfirmStoreEmail({ brandName, link, found }: {
  readonly brandName: string;
  /** Null when the address had only part of it. */
  readonly link: StoreEmailLink | null;
  readonly found: StoreEmailFound;
}) {
  const t = useTranslate();
  const [answer, setAnswer] = useState<StoreEmailFound | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, run] = useFormWork(setProblem);

  if (answer?.ok) {
    return (
      <AuthShell brandName={brandName} title="auth.storeEmail.done" subtitle={t('auth.storeEmail.done.sub', { store: answer.storeName })}>
        <Text as="p" tone="subdued">{t('auth.storeEmail.close')}</Text>
      </AuthShell>
    );
  }
  const refused = found.ok ? (answer && !answer.ok && !answer.retry ? answer : null) : found;
  if (refused || !found.ok || !link) {
    return (
      <AuthShell brandName={brandName} title="auth.linkFailed" subtitle={refused?.error}>
        <Text as="p" tone="subdued">{t('auth.storeEmail.again')}</Text>
      </AuthShell>
    );
  }

  const wrong = problem ?? (answer && !answer.ok ? t(answer.error, answer.params) : null);
  return (
    <AuthShell brandName={brandName} title="auth.storeEmail" subtitle={t('auth.storeEmail.sub', { store: found.storeName, email: found.email })}>
      <BlockStack gap="400">
        {wrong ? <div role="alert"><Banner tone="critical">{wrong}</Banner></div> : null}
        <Text as="p" tone="subdued">{t('auth.storeEmail.ignore')}</Text>
        <Button
          variant="primary"
          size="large"
          fullWidth
          loading={pending}
          onClick={() => run(async () => { setProblem(null); setAnswer(await storeEmailLink('confirm', link)); })}
        >
          {t('auth.storeEmail.confirm')}
        </Button>
      </BlockStack>
    </AuthShell>
  );
}
