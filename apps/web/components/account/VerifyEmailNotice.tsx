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

import { resendConfirmation, type EmailRequest } from '../../app/actions/email-requests';

export function VerifyEmailNotice({ email }: { email: string }) {
  const t = useTranslate();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    // Rejects when there is no network at all, and this is above every screen.
    const result: EmailRequest = await resendConfirmation().catch(() => ({
      ok: false,
      error: 'error.unreachable',
    }));
    setError(result.ok ? null : t(result.error ?? 'banner.email.failed', result.params));
    setSent(result.ok);
  });

  if (sent) {
    return (
      <Banner tone="success" title={t('banner.email.sent')}>
        <Text as="p" variant="bodyMd">
          {t('banner.email.sent.body', { email })}
        </Text>
      </Banner>
    );
  }

  return (
    <Banner
      tone="warning"
      title={t('banner.email.confirm')}
      action={{
        content: t(pending ? 'banner.email.sending' : 'banner.email.resend'),
        onAction: () => void run(),
      }}
    >
      <Text as="p" variant="bodyMd">
        {error ?? t('banner.email.why', { email })}
      </Text>
    </Banner>
  );
}
