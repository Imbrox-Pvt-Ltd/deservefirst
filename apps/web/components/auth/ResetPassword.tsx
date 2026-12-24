'use client';

/**
 * Web · components/auth/ResetPassword.tsx
 * Setting a new password from an emailed link.
 *
 * Says plainly that every other session will end, BEFORE the button rather than
 * after the fact. Somebody signed in on a phone deserves to know the phone is
 * about to be signed out; discovering it afterwards reads as a bug.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PASSWORD_LIMITS, passwordProblem } from '@deservefirst/contracts';
import { AuthShell, BlockStack, Button, Link, PasswordStrength, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { resetPassword } from '../../app/actions/auth';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;
export function ResetPassword({ token }: { token: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);

  const form = useAuthForm(() => setPassword(''));
  const { pending, run } = useAction(async () => {
    if (await form.ask(() => resetPassword({ token, password }))) setDone(true);
  });

  if (done) {
    return (
      <AuthShell
        brandName={BRAND}
        title={t('auth.passwordChanged')}
        subtitle="auth.passwordChanged.sub"
        pageNote={t('auth.needHelp.store')}
      >
        <Button variant="primary" size="large" fullWidth onClick={() => router.push('/lookup')}>
          {t('auth.goToSignIn')}
        </Button>
      </AuthShell>
    );
  }

  if (!token) {
    return (
      <AuthShell
        brandName={BRAND}
        title={t('auth.linkIncomplete')}
        subtitle="auth.linkIncomplete.sub"
        pageNote={t('auth.needHelp.store')}
      >
        <Link url="/forgot-password">{t('auth.askNewLink')}</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={BRAND}
      title={t('auth.setNewPassword')}
      subtitle="auth.setNewPassword.sub"
      pageNote={t('auth.needHelp.store')}
      footer={
        <Text as="span" variant="bodySm" tone="subdued">
          {t('auth.signsOutElsewhere')}
        </Text>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const problem = passwordProblem(password);
          if (problem) {
            form.refuse(`password.error.${problem}`, PASSWORD_LIMITS);
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner}

          <BlockStack gap="200">
            <TextField
              label={t('auth.field.password.new')}
              type="password"
              value={password}
              autoComplete="new-password"
              autoFocus
              revealable
              onChange={setPassword}
            />
            <PasswordStrength value={password} />
          </BlockStack>

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.changePassword')}
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
