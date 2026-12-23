'use client';

/**
 * Web · components/auth/MfaStep.tsx
 * The six-digit code, at sign-in.
 *
 * `inputMode="numeric"` and `autoComplete="one-time-code"` between them get the
 * numeric keypad on a phone and let the OS offer the code it just saw in a
 * notification. Without them somebody types six digits on a full keyboard while
 * looking at another app.
 *
 * The recovery-code alternative is always visible, not hidden behind "having
 * trouble?". The person who needs it has lost their phone, and hunting for a
 * disclosure is the last thing that should stand between them and their account.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { storePickerUrl } from '../../lib/auth-entry';
import { useState } from 'react';

import { AuthShell, BlockStack, Button, Link, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { submitMfaCode } from '../../app/actions/auth';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;

export function MfaStep({ rid, returnPath }: { rid: string; returnPath: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);

  const form = useAuthForm();
  const { pending, run } = useAction(async () => {
    const result = await form.ask(() => submitMfaCode({ rid, code, useRecoveryCode: useRecovery }));
    if (!result) return;
    // Same rule as the password step: the picker is told where they were
    // going rather than being handed a bare `/`.
    router.push(
      result.step === 'store-select'
        ? returnPath && returnPath !== '/'
          ? storePickerUrl(returnPath)
          : '/'
        : returnPath,
    );
    router.refresh();
  });

  return (
    <AuthShell
      brandName={BRAND}
      title={t('auth.twoStep')}
      subtitle={useRecovery ? t('auth.twoStep.sub.recovery') : t('auth.twoStep.sub.app')}
      pageNote={t('auth.needHelp.store')}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!code.trim()) {
            form.refuse(useRecovery ? 'state.code.recovery' : 'state.code.sixDigits');
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner}

          <TextField
            label={useRecovery ? t('auth.field.recovery') : t('auth.field.verification')}
            value={code}
            autoFocus
            // Lets the OS offer a code it has just seen, and brings up digits.
            autoComplete={useRecovery ? 'off' : 'one-time-code'}
            inputMode={useRecovery ? undefined : 'numeric'}
            onChange={setCode}
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.verifyCode')}
          </Button>

          <div style={{ textAlign: 'center' }}>
            <Link
              onClick={() => {
                setUseRecovery((current) => !current);
                setCode('');
                form.clear();
              }}
            >
              {t(useRecovery ? 'auth.useAuthenticator' : 'auth.useRecoveryCode')}
            </Link>
          </div>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
