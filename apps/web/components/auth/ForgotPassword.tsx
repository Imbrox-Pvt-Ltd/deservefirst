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
import { AuthShell, BlockStack, Button, Link, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { requestResetLink } from '../../app/actions/email-requests';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;

export function ForgotPassword({ initialEmail = '' }: { initialEmail?: string }) {
  const t = useTranslate();
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);

  const form = useAuthForm();
  const { pending, run } = useAction(async () => {
    if (await form.ask(() => requestResetLink(email))) setSent(true);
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
            {t('auth.resetSent.help')}
          </Text>
          <Link url="/lookup">{t('auth.backToSignIn')}</Link>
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
      footer={<Link url="/lookup">{t('auth.backToSignIn')}</Link>}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!isValidEmail(email)) {
            form.refuse('state.email.invalid');
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner}

          <TextField
            size="large"
            label={t('auth.field.email')}
            type="email"
            value={email}
            autoComplete="username"
            autoFocus
            onChange={setEmail}
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.emailMeLink')}
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
