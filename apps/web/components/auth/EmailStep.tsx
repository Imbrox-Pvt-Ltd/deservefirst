'use client';

/**
 * Web · components/auth/EmailStep.tsx
 * "Does this address have an account?" — the first screen, and the fork.
 *
 * One screen, one question. The server answers with the step to go to next and
 * this navigates there by URL, so the address bar and the flow always agree and
 * a reload lands back where it was.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { isValidEmail } from '@deservefirst/contracts';
import { AuthShell, Banner, BlockStack, Button, Text, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { lookupEmail } from '../../app/actions/auth';
import type { FlowIntent } from '../../lib/auth-flow';
import type { SignInMethod } from '../../lib/sign-in-methods';
import { SignInAlternatives } from '../SignInAlternatives';
import { HaveAccountNote, NewHereNote } from './HaveAccountNote';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;

export function EmailStep({
  returnPath,
  intent,
  methods,
  initialEmail,
  invitedOnly = false,
  signingUp = false,
  startedAgain = false,
}: {
  returnPath: string;
  intent: FlowIntent;
  methods: readonly SignInMethod[];
  initialEmail: string;
  /** Said up front: an address with no account is then refused like a wrong password. */
  invitedOnly?: boolean;
  /** They asked for an account, so the screen does not say "Log in". */
  signingUp?: boolean;
  /** They came from a sign-in that is over. */
  startedAgain?: boolean;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [email, setEmail] = useState(initialEmail);

  const form = useAuthForm();
  const { pending, run } = useAction(async () => {
    const result = await form.ask(() => lookupEmail(email, returnPath, intent));
    if (!result) return;
    // The server decided the step; go to the URL that renders it.
    router.push(result.nextUrl ?? '/lookup');
  });

  return (
    <AuthShell
      brandName={BRAND}
      title={t(signingUp ? 'auth.signup.email.title' : 'auth.login')}
      subtitle={t(signingUp ? 'auth.signup.email.sub' : 'auth.continueTo', { brand: BRAND })}
      heading={signingUp ? 'page' : 'card'}
      pageNote={signingUp ? undefined : t('auth.needHelp.store')}
      footer={
        <BlockStack gap="600">
          <SignInAlternatives methods={methods} />
          {signingUp ? <HaveAccountNote /> : invitedOnly ? null : <NewHereNote returnPath={returnPath} intent={intent} />}
        </BlockStack>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          /**
           * The same rule the server uses, imported rather than rewritten. The
           * two had drifted — this accepted `someone@nowhere` and the server
           * did not — so a typo cost a round trip to be told off.
           */
          if (!isValidEmail(email)) {
            form.refuse('state.email.invalid');
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner ??
            (startedAgain ? <Banner tone="info">{t('auth.error.startAgain')}</Banner> : null)}

          {invitedOnly ? (
            <Text as="p" tone="subdued">
              {t('auth.invitedOnly.note')}
            </Text>
          ) : null}

          <div className={signingUp ? 'df-float' : undefined}>
            <TextField
              label={t(signingUp ? 'auth.emailAddress' : 'auth.field.email')}
              type="email"
              size="large"
              // Empty but there: the stylesheet asks whether it shows, to know where the label goes.
              placeholder={signingUp ? ' ' : undefined}
              value={email}
              autoComplete="username"
              autoFocus
              onChange={setEmail}
            />
          </div>

          {/**
           * Only the button shows it is working. The field stays editable, so
           * somebody who spots a typo mid-request can fix it rather than watch
           * a greyed-out form.
           */}
          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.continueWithEmail')}
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
