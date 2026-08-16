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

import { AuthShell, Banner, BlockStack, Button, Link, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { submitMfaCode } from '../../app/actions/auth';

const BRAND = themeMeta.platformName;

export function MfaStep({ rid, returnPath }: { rid: string; returnPath: string }) {
  const router = useRouter();
  const t = useTranslate();
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await submitMfaCode({ rid, code, useRecoveryCode: useRecovery });
    if (!result.ok) {
      setError(result.error ?? t('state.code.rejected'));
      return;
    }
    setError(null);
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
      title="Two-step verification"
      subtitle={
        useRecovery
          ? 'Enter one of the recovery codes you saved.'
          : 'Enter the six-digit code from your authenticator app.'
      }
      pageNote="Need help? Contact your store owner or administrator."
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!code.trim()) {
            setError(useRecovery ? t('state.code.recovery') : t('state.code.sixDigits'));
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            label={useRecovery ? 'Recovery code' : 'Verification code'}
            value={code}
            autoFocus
            // Lets the OS offer a code it has just seen, and brings up digits.
            autoComplete={useRecovery ? 'off' : 'one-time-code'}
            inputMode={useRecovery ? undefined : 'numeric'}
            onChange={setCode}
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Verify
          </Button>

          <div style={{ textAlign: 'center' }}>
            <Link
              onClick={() => {
                setUseRecovery((current) => !current);
                setCode('');
                setError(null);
              }}
            >
              {useRecovery ? 'Use your authenticator instead' : 'Use a recovery code'}
            </Link>
          </div>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
