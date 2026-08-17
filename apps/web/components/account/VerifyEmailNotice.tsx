'use client';

/**
 * Web · components/account/VerifyEmailNotice.tsx
 * "Confirm your email" — shown until the address is confirmed.
 *
 * A BANNER, not a wall. Somebody who has just signed up should be able to look
 * around; blocking the admin until they check their inbox is how a trial ends
 * before it starts. It is also not dismissible, because dismissing it would
 * mean never seeing it again on the one thing that has to happen eventually.
 *
 * Nothing in the admin depends on a confirmed address yet. This exists so that
 * when something does — a password reset, a payout, a customer email from the
 * store — it is already true rather than a new obstacle appearing that day.
 * Layer: web.
 */

import { useState } from 'react';

import { Banner, Text, useAction, useTranslate } from '@deservefirst/ui';

import { resendVerification } from '../../app/actions/security';

export function VerifyEmailNotice({ email }: { email: string }) {
  const t = useTranslate();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await resendVerification();
    if (!result.ok) {
      setError(result.error ?? t('state.actionFailed'));
      return;
    }
    setError(null);
    setSent(true);
  });

  if (sent) {
    return (
      <Banner tone="success" title={t('banner.email.sent')}>
        <Text as="p" variant="bodyMd">
          Check {email}. The link works for 24 hours.
        </Text>
      </Banner>
    );
  }

  return (
    <Banner
      tone="warning"
      title={t('banner.email.confirm')}
      action={{ content: pending ? 'Sending…' : 'Resend confirmation', onAction: () => void run() }}
    >
      <Text as="p" variant="bodyMd">
        {error ?? `We sent a link to ${email}. Confirming it is how you can reset your password later.`}
      </Text>
    </Banner>
  );
}
