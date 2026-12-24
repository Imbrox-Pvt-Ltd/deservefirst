'use client';

/**
 * Web · components/auth/ConfirmWithPassword.tsx
 * A sign-up letter opened somewhere the sign-up did not happen.
 *
 * Anybody can sign up with somebody else's address, so the letter also reaches
 * people who never did. Following it must not confirm a stranger's password for
 * them: the one who signed up types theirs, and the one who did not is told
 * what happened and how to take their address back.
 * Layer: web.
 */

import { useState } from 'react';

import { AuthShell, BlockStack, Button, Link, Text, TextField, useAction, useTranslate } from '@deservefirst/ui';

import { confirmAddress } from '../../app/actions/confirm-address';
import { useAuthForm } from './use-auth-form';
import { VerifyEmailScreen } from './VerifyEmailScreen';

export function ConfirmWithPassword({
  token,
  brandName,
}: {
  readonly token: string;
  readonly brandName: string;
}) {
  const t = useTranslate();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const form = useAuthForm(() => setPassword(''));
  const { pending, run } = useAction(async () => {
    if (await form.ask(() => confirmAddress({ token, password }))) setDone(true);
  });

  if (done) return <VerifyEmailScreen brandName={brandName} confirmed />;

  return (
    <AuthShell
      brandName={brandName}
      title="auth.confirmEmail"
      subtitle="auth.confirm.password"
      pageNote={t('auth.needHelp.store')}
    >
      <BlockStack form gap="400">
        {form.banner}
        <TextField
          size="large"
          label={t('auth.field.password')}
          type="password"
          value={password}
          autoComplete="current-password"
          autoFocus
          revealable
          disabled={pending}
          onChange={setPassword}
        />
        <Button
          submit
          variant="primary"
          size="large"
          fullWidth
          loading={pending}
          disabled={password === ''}
          onClick={() => void run()}
        >
          {form.submitLabel('auth.confirmEmail')}
        </Button>
        <Text as="p" variant="bodyMd" tone="subdued">
          {t('auth.confirm.notYou')}
        </Text>
        <Link url="/forgot-password">{t('auth.confirm.takeBack')}</Link>
      </BlockStack>
    </AuthShell>
  );
}
