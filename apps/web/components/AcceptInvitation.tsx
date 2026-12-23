'use client';

/**
 * Web · components/AcceptInvitation.tsx
 * Where an invited colleague chooses a password and gets in.
 *
 * Batch 17 shipped the accept and left the first run half-done: the account had
 * no password, so the honest instruction on this screen was "use Forgot
 * password once". That is a real gap dressed as guidance — it asks somebody
 * who has just been welcomed to go and recover an account they have never had.
 *
 * The token is spent by THIS form, not by opening the page. Accepting on sight
 * would burn it to render a field, and anybody who closed the tab — or whose
 * mail client prefetched the link — would return to "already used" holding an
 * account they cannot sign into.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { AuthShell, Banner, BlockStack, Button, Text, TextField, useTranslate } from '@deservefirst/ui';

import { acceptInvitation } from '../app/actions/auth';

export function AcceptInvitation({
  token,
  organizationName,
  email,
  needsPassword,
  brandName,
}: {
  readonly token: string;
  readonly organizationName: string;
  readonly email: string | null;
  /** False for somebody who already has an account — they are not asked again. */
  readonly needsPassword: boolean;
  readonly brandName: string;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  /**
   * Checked here as well as on the server, because this one cannot be checked
   * on the server: the confirmation field never leaves the browser. The
   * strength rules are the server's and are not duplicated.
   */
  const mismatch = needsPassword && confirm !== '' && password !== confirm;

  const submit = () =>
    startTransition(async () => {
      setError(null);
      if (needsPassword && password !== confirm) {
        setError(t('state.password.mismatch'));
        return;
      }

      const result = await acceptInvitation(token, needsPassword ? password : undefined);
      if (!result.ok) {
        setError(result.error ?? t('state.actionFailed'));
        return;
      }
      router.push('/lookup');
    });

  return (
    <AuthShell
      brandName={brandName}
      /**
       * The name is RESOLVED before it is interpolated (**B58-005**).
       *
       * `t()` returns what it does not recognise unchanged, so a real
       * organisation name travels as the merchant's own value (**B67-003**)
       * while the stand-in the route hands down when the preview had no name —
       * `invitation.organization.unnamed` — becomes « votre organisation »
       * instead of putting the English `your organization` inside a French
       * sentence.
       */
      title={t('invitation.join', { name: t(organizationName) })}
      subtitle={
        needsPassword ? t('invitation.sub.choosePassword') : t('invitation.sub.accept')
      }
      pageNote={t('auth.needHelp.inviter')}
    >
      <BlockStack gap="400">
        {error ? (
          <Banner tone="critical" title={t('state.actionFailed')} onDismiss={() => setError(null)}>
            <Text as="p">{error}</Text>
          </Banner>
        ) : null}

        {email ? (
          <Text as="p" variant="bodyMd" tone="subdued">
            {`This invitation is for ${email}.`}
          </Text>
        ) : null}

        {needsPassword ? (
          <>
            <TextField
              label={t('auth.field.password')}
              type="password"
              value={password}
              autoComplete="new-password"
              disabled={pending}
              onChange={setPassword}
              helpText={t('auth.field.password.help')}
            />
            <TextField
              label={t('auth.field.password.confirm')}
              type="password"
              value={confirm}
              autoComplete="new-password"
              disabled={pending}
              onChange={setConfirm}
              error={mismatch ? 'Those two passwords are not the same.' : undefined}
            />
          </>
        ) : (
          <Text as="p" variant="bodyMd" tone="subdued">
            {/*
              * Somebody joining a second organisation already has a password.
              * Asking them to pick a new one would be a screen that changes a
              * credential they did not come here to change.
              */}
            You already have an account, so there is nothing to set up — accepting adds this
            organization to it.
          </Text>
        )}

        <Button
          variant="primary"
          size="large"
          fullWidth
          loading={pending}
          disabled={needsPassword && (password === '' || confirm === '')}
          onClick={submit}
        >
          {needsPassword ? 'Set password and join' : 'Accept invitation'}
        </Button>
      </BlockStack>
    </AuthShell>
  );
}
