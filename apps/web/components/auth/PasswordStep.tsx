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

import { storePickerUrl } from '../../lib/auth-entry';
import { useState } from 'react';

import { AuthShell, BlockStack, Button, Link, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { signIn } from '../../app/actions/auth';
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
      router.push(`/lookup?rid=${encodeURIComponent(rid)}`);
      router.refresh();
      return;
    }

    if (result.step === 'store-select') {
      /**
       * The picker, TOLD where this person was going.
       *
       * It used to push a bare `/` and drop `returnPath` on the floor, so a
       * multi-store account could never deep-link past the picker even when the
       * path named a store they own (gap B01-002). The picker decides what to
       * do with it — it is the only place that knows the memberships.
       */
      router.push(returnPath && returnPath !== '/' ? storePickerUrl(returnPath) : '/');
      router.refresh();
      return;
    }
    router.push(returnPath);
    router.refresh();
  });

  return (
    <AuthShell brandName={BRAND} title={t('auth.login')} subtitle={email} pageNote={t('auth.needHelp.store')}>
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

          {/**
           * A real field, so a password manager can see which account this
           * password belongs to. Hidden inputs are ignored by some managers.
           */}
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />

          <TextField
            label={t('auth.field.password')}
            type="password"
            value={password}
            autoComplete="current-password"
            autoFocus
            revealable
            onChange={setPassword}
          />

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.login')}
          </Button>

          <div style={{ textAlign: 'center' }}>
            {/* Carries the address across, so nobody types it twice. */}
            <Link url={`/forgot-password?email=${encodeURIComponent(email)}`}>
              {t('auth.forgotPassword')}
            </Link>
          </div>

          <div style={{ textAlign: 'center' }}>
            {/* A link, not a handler: a different address is a new flow. */}
            <Link url="/lookup">{t('auth.differentEmail')}</Link>
          </div>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
