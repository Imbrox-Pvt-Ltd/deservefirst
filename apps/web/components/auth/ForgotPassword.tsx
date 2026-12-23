'use client';

/**
 * Web · components/auth/ForgotPassword.tsx
 * Asking for a reset link.
 *
 * The confirmation is shown for ANY address, because the server answers the
 * same either way. A screen that only confirmed for real accounts would put the
 * oracle back in the user interface after the API had carefully removed it.
 * Layer: web.
 */

import { useState } from 'react';

import { isValidEmail } from '@deservefirst/contracts';
import { AuthShell, Banner, BlockStack, Button, Link, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { requestResetLink } from '../../app/actions/email-requests';

const BRAND = themeMeta.platformName;

export function ForgotPassword({ initialEmail = '' }: { initialEmail?: string }) {
  const t = useTranslate();
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await requestResetLink(email);
    setSent(result.ok);
    setError(result.ok ? null : t(result.error ?? 'state.actionFailed'));
  });

  if (sent) {
    return (
      <AuthShell
        brandName={BRAND}
        title={t('auth.checkInbox')}
        subtitle="auth.reset.sent"
        pageNote={t('auth.needHelp.store')}
      >
        <BlockStack gap="400">
          <Text as="p" variant="bodyMd" tone="subdued">
            The link works for 30 minutes and only once. If it does not arrive, check the
            address and try again.
          </Text>
          <Link url="/lookup">Back to sign in</Link>
        </BlockStack>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={BRAND}
      title={t('auth.resetPassword')}
      subtitle="auth.resetPassword.sub"
      pageNote={t('auth.needHelp.store')}
      footer={<Link url="/lookup">Back to sign in</Link>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isValidEmail(email)) {
            setError(t('state.email.invalid'));
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            label={t('auth.field.email')}
            type="email"
            value={email}
            autoComplete="username"
            autoFocus
            onChange={setEmail}
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Email me a link
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
