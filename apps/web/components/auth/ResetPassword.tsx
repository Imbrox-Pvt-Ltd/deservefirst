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

import { AuthShell, Banner, BlockStack, Button, Link, PasswordStrength, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { resetPassword } from '../../app/actions/auth';

const BRAND = themeMeta.platformName;
const MIN_PASSWORD = 8;

export function ResetPassword({ token }: { token: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const { pending, run } = useAction(async () => {
    const result = await resetPassword({ token, password });
    if (!result.ok) {
      setError(result.error ?? t('state.actionFailed'));
      return;
    }
    setDone(true);
  });

  if (done) {
    return (
      <AuthShell
        brandName={BRAND}
        title="Password changed"
        subtitle="Sign in with your new password."
        pageNote="Need help? Contact your store owner or administrator."
      >
        <Button variant="primary" size="large" fullWidth onClick={() => router.push('/lookup')}>
          Sign in
        </Button>
      </AuthShell>
    );
  }

  if (!token) {
    return (
      <AuthShell
        brandName={BRAND}
        title="That link is incomplete"
        subtitle="Open the link from your email again, or ask for a new one."
        pageNote="Need help? Contact your store owner or administrator."
      >
        <Link url="/forgot-password">Ask for a new link</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={BRAND}
      title="Set a new password"
      subtitle="Choose something you have not used here before."
      pageNote="Need help? Contact your store owner or administrator."
      footer={
        <Text as="span" variant="bodySm" tone="subdued">
          Changing your password signs you out everywhere else.
        </Text>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (password.length < MIN_PASSWORD) {
            setError(t('state.password.tooShort', { min: MIN_PASSWORD }));
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <BlockStack gap="200">
            <TextField
              label="New password"
              type="password"
              value={password}
              autoComplete="new-password"
              autoFocus
              revealable
              onChange={setPassword}
            />
            <PasswordStrength value={password} minimum={MIN_PASSWORD} />
          </BlockStack>

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Change password
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
