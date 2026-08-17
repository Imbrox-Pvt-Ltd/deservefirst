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

const BRAND = themeMeta.platformName;
const NEED_HELP = 'Need help? Contact your store owner or administrator.';

export function EmailStep({
  returnPath,
  intent,
  methods,
  initialEmail,
}: {
  returnPath: string;
  intent: FlowIntent;
  methods: readonly SignInMethod[];
  initialEmail: string;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await lookupEmail(email, returnPath, intent);
    if (!result.ok) {
      setError(result.error ?? t('state.actionFailed'));
      return;
    }
    setError(null);
    // The server decided the step; go to the URL that renders it.
    router.push(result.nextUrl ?? '/lookup');
  });

  return (
    <AuthShell
      brandName={BRAND}
      title={t('auth.login')}
      subtitle={t('auth.continueTo', { brand: BRAND })}
      pageNote={NEED_HELP}
      footer={<SignInAlternatives methods={methods} />}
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
            setError(t('state.email.invalid'));
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            label="Email"
            type="email"
            value={email}
            autoComplete="username"
            autoFocus
            onChange={setEmail}
          />

          {/**
           * Only the button shows it is working. The field stays editable, so
           * somebody who spots a typo mid-request can fix it rather than watch
           * a greyed-out form.
           */}
          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Continue with email
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
