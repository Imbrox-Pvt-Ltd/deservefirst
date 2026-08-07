'use client';

/**
 * Web · components/auth/SignupStep.tsx
 * Creating the account, for an address the lookup did not recognise.
 *
 * ONE screen for both flows, rendered differently by intent. The captured
 * reference makes this explicit: NORMAL-FLOW/03 and PARTNER-FLOW/04 are the
 * same URL and the same layout, and they differ in four places —
 *
 *   heading      "Start your free trial"   vs  "Create an account"
 *   subtitle     the trial terms           vs  "…will allow you to partner…"
 *   name fields  absent                    vs  first + last
 *   country      shown below the card      vs  absent
 *
 * Two components would drift; one component with a table of differences cannot.
 * The intent comes off the FLOW, not off the URL, so it cannot be switched
 * half-way through by editing the address bar.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import {
  AuthShell,
  Banner,
  BlockStack,
  Box,
  Button,
  InlineGrid,
  Link,
  Select,
  Text,
  TextField,
  PasswordStrength,
  themeMeta,
  useAction,
} from '@deservefirst/ui';

import { createAccount } from '../../app/actions/auth';
import type { FlowIntent } from '../../lib/auth-flow';
import { COUNTRIES, DEFAULT_COUNTRY } from '../../lib/countries';

const BRAND = themeMeta.platformName;
const NEED_HELP = 'Need help? Contact your store owner or administrator.';

/** Mirrors the API's policy, stated up front rather than only on rejection. */
const MIN_PASSWORD = 8;

/** The four differences, in one place, so neither variant can drift. */
const BY_INTENT: Record<
  FlowIntent,
  { title: string; subtitle: string; names: boolean; country: boolean }
> = {
  store: {
    title: 'Start your free trial',
    subtitle: `Set up your store on ${BRAND}. No card required.`,
    names: false,
    country: true,
  },
  partner: {
    title: 'Create an account',
    subtitle: `Your account will allow you to partner with ${BRAND}.`,
    names: true,
    country: false,
  },
};

export function SignupStep({
  rid,
  email,
  intent,
  returnPath,
}: {
  rid: string;
  email: string;
  intent: FlowIntent;
  returnPath: string;
}) {
  const router = useRouter();
  const variant = BY_INTENT[intent];

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [error, setError] = useState<string | null>(null);

  const { pending, run } = useAction(async () => {
    const result = await createAccount({ rid, password, firstName, lastName, country });
    if (!result.ok) {
      setError(result.error ?? 'Could not create your account');
      return;
    }
    setError(null);
    /**
     * Where they were going, if they said.
     *
     * This used to send anybody whose next step was `store-select` to `/`, and
     * a brand new account ALWAYS has that next step — so every signup that
     * carried a destination lost it. Somebody who started at `/partners/signup`
     * was put in front of "Create your first store", which is the merchant
     * onboarding and not the thing they asked for.
     *
     * `/` remains the answer when there is nowhere else to be: it is the
     * store picker, which for an account with no stores is the invitation to
     * create one.
     */
    router.push(returnPath && returnPath !== '/' ? returnPath : '/');
    router.refresh();
  });

  return (
    <AuthShell
      brandName={BRAND}
      title={variant.title}
      subtitle={variant.subtitle}
      pageNote={NEED_HELP}
      below={
        variant.country ? (
          /**
           * Below the card, as in the reference. It is not part of creating the
           * account — it sets the store's market — so putting it inside the
           * form would read as another thing to fill in before continuing.
           */
          <Box maxWidth="200px">
            <Select
              label="Country/region"
              labelHidden
              // Copied because the design system's prop is mutable; the
              // exported list stays readonly so nobody sorts it in place.
              options={[...COUNTRIES]}
              value={country}
              onChange={setCountry}
            />
          </Box>
        ) : null
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (password.length < MIN_PASSWORD) {
            setError(`Your password must be at least ${MIN_PASSWORD} characters.`);
            return;
          }
          setError(null);
          void run();
        }}
      >
        <BlockStack gap="400">
          {error ? <Banner tone="critical">{error}</Banner> : null}

          {/**
           * The address, shown and not editable — the reference's grey row with
           * "Change" beside it. Change goes back to the lookup rather than
           * editing here, because a different address is a different flow.
           */}
          <Box
            background="surfaceSecondary"
            borderRadius="200"
            padding="300"
          >
            <InlineGrid columns="1fr auto" gap="200">
              <BlockStack gap="50">
                <Text as="span" variant="bodySm" tone="subdued">
                  Email address
                </Text>
                <Text as="span" variant="bodyMd">
                  {email}
                </Text>
              </BlockStack>
              <Link url="/lookup">Change</Link>
            </InlineGrid>
          </Box>

          {variant.names ? (
            <InlineGrid columns={2} gap="300">
              <TextField
                label="First name"
                value={firstName}
                autoComplete="given-name"
                onChange={setFirstName}
              />
              <TextField
                label="Last name"
                value={lastName}
                autoComplete="family-name"
                onChange={setLastName}
              />
            </InlineGrid>
          ) : null}

          <BlockStack gap="200">
            <TextField
              label="Create a password"
              type="password"
              value={password}
              autoComplete="new-password"
              revealable
              onChange={setPassword}
            />
            {/* The meter carries the requirement, so the rule is not stated
                twice in two places that could drift apart. */}
            <PasswordStrength value={password} minimum={MIN_PASSWORD} />
          </BlockStack>

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            Create account
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
