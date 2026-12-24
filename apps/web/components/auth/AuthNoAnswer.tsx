'use client';

/**
 * Web · components/auth/AuthNoAnswer.tsx
 * A sign-in, invitation or confirmation link that could not be checked.
 *
 * Not the same as a link that is refused. Saying "that invitation did not work"
 * while the server was down told people to ask for another one they did not need.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { AuthShell, Banner, BlockStack, Button, useTranslate } from '@deservefirst/ui';

import { platformName } from '../../lib/brand';
import type { AuthRefusal } from '../../lib/auth-call';

export function AuthNoAnswer({ title = 'auth.login', refusal, again }: {
  readonly title?: string;
  readonly refusal: AuthRefusal;
  /** Where to try again, when it is not this very page. */
  readonly again?: string;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [pending, startTransition] = useTransition();

  return (
    <AuthShell brandName={platformName} title={title}>
      <BlockStack gap="400">
        <Banner tone="critical">{t(refusal.error, refusal.params)}</Banner>
        <Button
          variant="primary"
          size="large"
          fullWidth
          loading={pending}
          onClick={() => startTransition(() => (again ? router.push(again) : router.refresh()))}
        >
          {t('platform.retry')}
        </Button>
      </BlockStack>
    </AuthShell>
  );
}
