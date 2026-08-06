'use client';

/**
 * Web · components/SignIn.tsx
 * Signing in: email, then password, then which store you are signing in TO.
 *
 * Three steps rather than one screen, matching the reference. They are three
 * different questions and merging them would mean a store picker that appears
 * and disappears under the password field depending on how many stores somebody
 * turns out to have.
 *
 * THE EMAIL STEP DELIBERATELY DOES NOT CALL THE API. It only moves to the next
 * step. Looking the address up first is what the reference does, and it is also
 * how a login screen becomes an account-existence oracle: anyone could type an
 * address and learn from the response whether it is registered. Both fields go
 * to the server together, and the failure message is whatever the API said,
 * unchanged — it does not say which of the two was wrong, for the same reason.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { AuthShell, Banner, BlockStack, Button, Link, Text, TextField, themeMeta } from '@deservefirst/ui';

import { chooseStore, signIn } from '../app/actions/auth';

type Store = { id: string; handle: string; name: string };
type Step = 'email' | 'password' | 'store';

const BRAND = themeMeta.platformName;

/**
 * Present, not valid. A real check is the server's job, and anything stricter
 * here rejects addresses that work — the rule is longer and stranger than the
 * shape people write down.
 */
const looksLikeEmail = (value: string) => /.+@.+/.test(value.trim());

const NEED_HELP = 'Need help? Contact your store owner or administrator.';

export function SignIn({ returnPath }: { returnPath: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [stores, setStores] = useState<readonly Store[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await signIn(email, password);
      if (!result.ok) {
        setError(result.error ?? 'Could not sign in');
        return;
      }
      setError(null);

      if (result.step === 'store-select' && result.stores?.length) {
        setStores(result.stores);
        setStep('store');
        return;
      }
      router.push(returnPath);
      router.refresh();
    });

  const pick = (store: Store) =>
    startTransition(async () => {
      const result = await chooseStore(store.id);
      if (!result.ok) {
        setError(result.error ?? 'Could not open that store');
        return;
      }
      router.push(`/store/${store.handle}`);
      router.refresh();
    });

  if (step === 'store') {
    return (
      <AuthShell
        brandName={BRAND}
        title="Choose a store"
        subtitle="Everything after this is scoped to the one you pick. You can switch without signing in again."
        pageNote={NEED_HELP}
      >
        <BlockStack gap="200">
          {error ? <Banner tone="critical">{error}</Banner> : null}
          {stores.map((store) => (
            <Button
              key={store.id}
              size="large"
              fullWidth
              textAlign="left"
              disabled={pending}
              onClick={() => pick(store)}
            >
              {store.name}
            </Button>
          ))}
        </BlockStack>
      </AuthShell>
    );
  }

  if (step === 'password') {
    return (
      <AuthShell
        brandName={BRAND}
        title="Log in"
        subtitle={email}
        pageNote={NEED_HELP}
        footer={
          <Text as="span" tone="subdued">
            Forgotten it? Your store owner or administrator can reset it for you.
          </Text>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            if (!password) {
              setError('Enter your password.');
              return;
            }
            submit();
          }}
        >
          <BlockStack gap="300">
            {error ? <Banner tone="critical">{error}</Banner> : null}

            {/**
             * Rendered so a password manager can see the account it belongs to.
             * Hidden fields are ignored by some managers, so it is a real field
             * that is simply not editable here — changing it is a step back.
             */}
            <input type="hidden" name="username" autoComplete="username" value={email} readOnly />

            <TextField
              label="Password"
              type="password"
              value={password}
              autoComplete="current-password"
              autoFocus
              disabled={pending}
              onChange={setPassword}
            />

            <Button submit variant="primary" size="large" fullWidth loading={pending}>
              Log in
            </Button>

            <div style={{ textAlign: 'center' }}>
              <Link
                onClick={() => {
                  setStep('email');
                  setPassword('');
                  setError(null);
                }}
              >
                Use a different email
              </Link>
            </div>
          </BlockStack>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      brandName={BRAND}
      title="Log in"
      subtitle={`Continue to ${BRAND}`}
      pageNote={NEED_HELP}
      footer={
        <Text as="span" tone="subdued">
          New here? Accounts are created by invitation — ask your store owner to send you one.
        </Text>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          if (!looksLikeEmail(email)) {
            setError('Enter an email address.');
            return;
          }
          setError(null);
          setStep('password');
        }}
      >
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            label="Email"
            type="email"
            value={email}
            autoComplete="username"
            autoFocus
            disabled={pending}
            onChange={setEmail}
          />

          {/**
           * Enabled even when the field is empty, unlike a disabled-until-valid
           * button. A greyed-out control gives somebody nothing to press and no
           * reason why; pressing it and being told "Enter an email address" is
           * the answer they were looking for.
           */}
          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Continue with email
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
