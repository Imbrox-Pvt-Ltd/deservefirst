'use client';

/**
 * Web · components/auth/PasswordStep.tsx
 * The password, for an address the lookup recognised.
 *
 * The address is shown but not editable here — changing it is a step BACK to
 * the lookup, not an edit in place, because a different address is a different
 * flow and would leave this one waiting for a password nobody is going to give.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';

import { afterSignInUrl } from '../../lib/auth-entry';
import { urlForStep } from '../../lib/auth-steps';
import { useState } from 'react';

import { AuthShell, BlockStack, Button, Link, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { signIn } from '../../app/actions/auth';
import { AddressRow } from './AddressRow';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;

export function PasswordStep({
  rid,
  email,
  returnPath,
}: {
  rid: string;
  email: string;
  returnPath: string;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [password, setPassword] = useState('');

  const form = useAuthForm(() => setPassword(''));
  const { pending, run } = useAction(async () => {
    const result = await form.ask(() => signIn(email, password, rid));
    if (!result) return;

    /**
     * The server decides. A two-step challenge is not something this screen
     * can predict — it depends on the account, which is only known once the
     * password has been checked.
     */
    if (result.step === 'mfa') {
      router.replace(urlForStep({ rid, step: 'mfa' }, returnPath));
      router.refresh();
      return;
    }

    /**
     * REPLACED, so Back does not return to a password already accepted, and to
     * the address the page behind this form gives too: accepting the password
     * makes the browser draw that page again, and it answers with a redirect
     * that can arrive before or after this line.
     */
    router.replace(afterSignInUrl(returnPath));
    router.refresh();
  });

  return (
    <AuthShell brandName={BRAND} title={t('auth.login')} subtitle={t('auth.continueTo', { brand: BRAND })} pageNote={t('auth.needHelp.store')}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!password) {
            form.refuse('state.password.required');
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner}

          <AddressRow email={email} />

          {/**
           * A real field, so a password manager can see which account this
           * password belongs to. Hidden inputs are ignored by some managers.
           */}
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />

          <BlockStack gap="100">
            <TextField
              label={t('auth.field.password')}
              type="password"
              size="large"
              value={password}
              autoComplete="current-password"
              autoFocus
              revealable
              onChange={setPassword}
            />
            <div>
              {/* Carries the address across, so nobody types it twice. */}
              <Link removeUnderline url={`/forgot-password?email=${encodeURIComponent(email)}`}>
                {t('auth.forgotPassword')}
              </Link>
            </div>
          </BlockStack>

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.login')}
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
