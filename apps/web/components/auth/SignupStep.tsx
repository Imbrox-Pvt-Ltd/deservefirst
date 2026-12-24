'use client';

/**
 * Web · components/auth/SignupStep.tsx
 * Creating the account, for an address the lookup did not recognise.
 *
 * ONE screen for both flows, rendered differently by intent. The captured
 * reference makes this explicit: NORMAL-FLOW/03 and PARTNER-FLOW/04 are the
 * same URL and the same layout, and they differ in three places —
 *
 *   heading      "Create your account"     vs  "Create an account"
 *   subtitle     setting up a store        vs  "…will allow you to partner…"
 *   country      asked for                 vs  absent
 *
 * Both ask for a name, which the reference's store flow does not: it is what
 * readers see on a post, and an account without one had its address printed.
 *
 * Two components would drift; one component with a table of differences cannot.
 * The intent comes off the FLOW, not off the URL, so it cannot be switched
 * half-way through by editing the address bar.
 * Layer: web.
 */

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { PASSWORD_LIMITS, passwordProblem } from '@deservefirst/contracts';
import { AuthShell, BlockStack, Button, PasswordStrength, Select, TextField, themeMeta, useAction, useTranslate } from '@deservefirst/ui';

import { keepSignupLanguage } from '../../app/actions/account';
import { createAccount } from '../../app/actions/auth';
import { afterSignInUrl } from '../../lib/auth-entry';
import type { FlowIntent } from '../../lib/auth-flow';
import { DEFAULT_COUNTRY, type CountryOption } from '../../lib/countries';
import { AddressRow } from './AddressRow';
import { HaveAccountNote } from './HaveAccountNote';
import { PersonNameFields } from './PersonNameFields';
import { useAuthForm } from './use-auth-form';

const BRAND = themeMeta.platformName;

/** The three differences, in one place, so neither variant can drift. */
const BY_INTENT: Record<
  FlowIntent,
  { titleKey: string; subtitleKey: string; country: boolean }
> = {
  store: {
    titleKey: 'auth.signup.store.title',
    subtitleKey: 'auth.signup.store.sub',
    country: true,
  },
  partner: {
    titleKey: 'auth.signup.partner.title',
    subtitleKey: 'auth.signup.partner.sub',
    country: false,
  },
};

export function SignupStep({
  rid,
  email,
  intent,
  returnPath,
  countries,
}: {
  rid: string;
  email: string;
  intent: FlowIntent;
  returnPath: string;
  /** Named and sorted in the reader's language, which only the page knows. */
  countries: readonly CountryOption[];
}) {
  const router = useRouter();
  const variant = BY_INTENT[intent];

  const t = useTranslate();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);

  const form = useAuthForm(() => setPassword(''));
  const { pending, run } = useAction(async () => {
    const result = await form.ask(() => createAccount({ rid, password, firstName, lastName, country }));
    if (!result) return;
    await keepSignupLanguage().catch(() => undefined);
    /**
     * Where they were going, if they said: somebody who started at
     * `/partners/signup` is not shown the list of stores. Replaced, so
     * Back does not return to an account already made.
     */
    router.replace(afterSignInUrl(returnPath));
    router.refresh();
  });

  return (
    <AuthShell
      brandName={BRAND}
      title={t(variant.titleKey)}
      subtitle={t(variant.subtitleKey, { brand: BRAND })}
      heading="page"
      footer={<HaveAccountNote />}
      below={
        variant.country ? (
          <Select
            label={t('createOrg.country')}
            labelHidden
            options={[...countries]}
            value={country}
            onChange={setCountry}
          />
        ) : undefined
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (firstName.trim() === '') {
            form.refuse('account.error.firstName');
            return;
          }
          const problem = passwordProblem(password, { email });
          if (problem) {
            form.refuse(`password.error.${problem}`, PASSWORD_LIMITS);
            return;
          }
          form.clear();
          void run();
        }}
      >
        <BlockStack gap="400">
          {form.banner}

          <AddressRow email={email} labelled />

          <PersonNameFields
            firstName={firstName}
            lastName={lastName}
            onFirstName={setFirstName}
            onLastName={setLastName}
            floating
          />

          <BlockStack gap="200">
            <div className="df-float df-float--reveal">
              <TextField
                label={t('auth.field.password.create')}
                type="password"
                placeholder=" "
                value={password}
                autoComplete="new-password"
                revealable
                onChange={setPassword}
              />
            </div>
            {/* The meter carries the requirement, so the rule is not stated
                twice in two places that could drift apart. */}
            <PasswordStrength value={password} />
          </BlockStack>

          <Button submit variant="primary" size="large" fullWidth loading={pending}>
            {form.submitLabel('auth.createAccount')}
          </Button>
        </BlockStack>
      </form>
    </AuthShell>
  );
}
