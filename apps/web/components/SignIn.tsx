'use client';

/**
 * Web · components/SignIn.tsx
 * Signing in, and then choosing which store you are signing in TO.
 *
 * Two steps rather than one screen, because they are two different questions
 * and only the first has a wrong answer. Merging them would mean a store picker
 * that appears and disappears under the password field depending on how many
 * stores somebody turns out to have.
 *
 * The failure message is whatever the API said, unchanged. It deliberately does
 * not say WHICH of the email or the password was wrong — narrowing it here
 * would turn this form into an account-existence oracle, which is the one thing
 * a public login screen must not be.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { AuthShell, Banner, BlockStack, Button, Link, Text, TextField } from '@deservefirst/ui';

import { chooseStore, signIn } from '../app/actions/auth';

type Store = { id: string; handle: string; name: string };

const BRAND = 'Deservefirst';

export function SignIn({ returnPath }: { returnPath: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [stores, setStores] = useState<readonly Store[] | null>(null);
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

  if (stores) {
    return (
      <AuthShell
        brandName={BRAND}
        title="Choose a store"
        subtitle="Everything after this is scoped to the one you pick. You can switch without signing in again."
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

  return (
    <AuthShell
      brandName={BRAND}
      title="Log in"
      subtitle={`Continue to ${BRAND}`}
      footer={
        <Text as="span" tone="subdued">
          New here? <Link url="/register">Create an account</Link>
        </Text>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (email.trim() && password) submit();
        }}
      >
        <BlockStack gap="300">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          <TextField
            label="Email"
            type="email"
            value={email}
            autoComplete="username"
            disabled={pending}
            onChange={setEmail}
          />
          <TextField
            label="Password"
            type="password"
            value={password}
            autoComplete="current-password"
            disabled={pending}
            onChange={setPassword}
          />

          {/**
           * A real submit button, so Enter works from either field.
           * A click-only handler is the most common way a login form ends up
           * needing a mouse.
           */}
          <Button
            submit
            variant="primary"
            size="large"
            fullWidth
            loading={pending}
            disabled={!email.trim() || !password}
          >
            Log in
          </Button>

          <div style={{ textAlign: 'center' }}>
            <Link url="/forgot-password">Forgot password?</Link>
          </div>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
