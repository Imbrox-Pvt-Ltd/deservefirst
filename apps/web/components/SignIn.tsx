'use client';

/**
 * Web · components/SignIn.tsx
 * The whole session-less flow: email, then either a password or a new account,
 * then which store you are signing in TO.
 *
 * Four steps rather than one screen, matching the reference. The email step
 * asks the server whether the address is known and the server decides what
 * comes next — the browser never picks the step, it only reports what was
 * typed. That is also what makes the flow resumable and auditable: every step
 * after the first carries the `rid` the server minted.
 *
 * The lookup DOES tell an anonymous caller whether an address is registered.
 * That is the reference's behaviour and it is a deliberate trade; the API's
 * `submitLookup` is where the cost and the limits on it are written down.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import {
  AuthShell,
  Banner,
  BlockStack,
  Button,
  InlineGrid,
  Link,
  Text,
  TextField,
  themeMeta,
} from '@deservefirst/ui';

import { chooseStore, createAccount, lookupEmail, signIn } from '../app/actions/auth';
import { SignInAlternatives } from './SignInAlternatives';
import type { SignInMethod } from '../lib/sign-in-methods';

type Store = { id: string; handle: string; name: string };
type Step = 'email' | 'password' | 'signup' | 'store';

const BRAND = themeMeta.platformName;

/**
 * Present, not valid. A real check is the server's job, and anything stricter
 * here rejects addresses that work — the rule is longer and stranger than the
 * shape people write down.
 */
const looksLikeEmail = (value: string) => /.+@.+/.test(value.trim());

/** Mirrors the API's policy. Stated up front rather than only on rejection. */
const MIN_PASSWORD = 8;

const NEED_HELP = 'Need help? Contact your store owner or administrator.';

export function SignIn({
  returnPath,
  methods,
}: {
  returnPath: string;
  /** From the server's registry. Empty is survivable — see lib/sign-in-methods. */
  methods: readonly SignInMethod[];
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [rid, setRid] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [stores, setStores] = useState<readonly Store[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  /** Every step ends here: the server said what is next, so go there. */
  const land = (result: { step?: string; stores?: readonly Store[] }) => {
    if (result.step === 'store-select' && result.stores?.length) {
      setStores(result.stores);
      setStep('store');
      return;
    }
    router.push(returnPath);
    router.refresh();
  };

  const lookup = () =>
    startTransition(async () => {
      const result = await lookupEmail(email, returnPath);
      if (!result.ok) {
        setError(result.error ?? 'Could not continue');
        return;
      }
      setError(null);
      setRid(result.rid ?? null);
      // 'password' or 'signup' — the server's answer, not a guess from here.
      setStep(result.step === 'signup' ? 'signup' : 'password');
    });

  const submitPassword = () =>
    startTransition(async () => {
      const result = await signIn(email, password, rid ?? undefined);
      if (!result.ok) {
        setError(result.error ?? 'Could not sign in');
        return;
      }
      setError(null);
      land(result);
    });

  const submitSignup = () =>
    startTransition(async () => {
      if (!rid) {
        setError('That took too long. Start again.');
        setStep('email');
        return;
      }
      const result = await createAccount({ rid, password, firstName, lastName });
      if (!result.ok) {
        setError(result.error ?? 'Could not create your account');
        return;
      }
      setError(null);
      land(result);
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

  const restart = () => {
    setStep('email');
    setPassword('');
    setError(null);
    setRid(null);
  };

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
          {stores.length === 0 ? (
            <Text as="p" tone="subdued">
              This account does not have a store yet.
            </Text>
          ) : null}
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

  if (step === 'signup') {
    return (
      <AuthShell
        brandName={BRAND}
        title="Create an account"
        subtitle={
          <>
            {email} · <Link onClick={restart}>Change</Link>
          </>
        }
        pageNote={NEED_HELP}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            if (password.length < MIN_PASSWORD) {
              setError(`Your password must be at least ${MIN_PASSWORD} characters.`);
              return;
            }
            setError(null);
            submitSignup();
          }}
        >
          <BlockStack gap="400">
            {error ? <Banner tone="critical">{error}</Banner> : null}

            {/**
             * Both names optional, and neither blocks the button. They are how
             * a colleague recognises you in a list of staff, not something the
             * account cannot exist without.
             */}
            <InlineGrid columns={2} gap="300">
              <TextField
                label="First name"
                value={firstName}
                autoComplete="given-name"
                disabled={pending}
                onChange={setFirstName}
              />
              <TextField
                label="Last name"
                value={lastName}
                autoComplete="family-name"
                disabled={pending}
                onChange={setLastName}
              />
            </InlineGrid>

            <TextField
              label="Create a password"
              type="password"
              value={password}
              autoComplete="new-password"
              disabled={pending}
              helpText={`Must be at least ${MIN_PASSWORD} characters.`}
              onChange={setPassword}
            />

            <Button submit variant="primary" size="large" fullWidth loading={pending}>
              Create account
            </Button>
          </BlockStack>
        </form>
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
            Forgotten it? An administrator can reset it.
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
            setError(null);
            submitPassword();
          }}
        >
          <BlockStack gap="400">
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
              <Link onClick={restart}>Use a different email</Link>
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
      footer={<SignInAlternatives methods={methods} />}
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
          lookup();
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
