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

import { PASSWORD_LIMITS, passwordProblem } from '@deservefirst/contracts';
import { AuthShell, Banner, BlockStack, Button, Text, TextField, useTranslate } from '@deservefirst/ui';

import type { InvitationOffer } from '../app/actions/auth';
import {
  acceptInvitation,
  type AddressChoice as Choice,
  type HeldThings,
} from '../app/actions/confirm-address';
import { SIGN_IN_PATH } from '../lib/auth-entry';
import { roleLabel } from '../lib/staff-access';
import { AccountKept } from './auth/AccountKept';
import { AddressChoice } from './auth/AddressChoice';
import { PersonNameFields } from './auth/PersonNameFields';
import { useAuthForm } from './auth/use-auth-form';

export function AcceptInvitation({
  token,
  organizationName,
  email,
  needsPassword,
  startsAfresh = false,
  holds = null,
  offer,
  brandName,
}: {
  readonly token: string;
  readonly organizationName: string;
  readonly email: string | null;
  /** False for somebody who already has an account — they are not asked again. */
  readonly needsPassword: boolean;
  /** Somebody signed up with this address and never confirmed it. */
  readonly startsAfresh?: boolean;
  /** What is in that account, for its owner to keep or leave. */
  readonly holds?: HeldThings | null;
  /** The stores and role behind the link, when they could be read. */
  readonly offer: InvitationOffer | null;
  readonly brandName: string;
}) {
  const router = useRouter();
  const t = useTranslate();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [kept, setKept] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useAuthForm(() => {
    setPassword('');
    setConfirm('');
  });

  /**
   * Checked here as well as on the server, because this one cannot be checked
   * on the server: the confirmation field never leaves the browser. What a
   * password must be is the server's rule, read from the same place.
   */
  const mismatch = needsPassword && confirm !== '' && password !== confirm;

  const submit = () =>
    startTransition(async () => {
      form.clear();
      if (holds && !choice) {
        form.refuse('auth.choice.needed');
        return;
      }
      if (needsPassword && password !== confirm) {
        form.refuse('state.password.mismatch');
        return;
      }
      const problem = needsPassword ? passwordProblem(password, { email: email ?? undefined }) : null;
      if (problem) {
        form.refuse(`password.error.${problem}`, PASSWORD_LIMITS);
        return;
      }

      const joined = await form.ask(() =>
        acceptInvitation({ token, choice, ...(needsPassword ? { password, firstName, lastName } : {}) }),
      );
      if (!joined) return;
      if (joined.toReview) {
        setKept(true);
        return;
      }
      router.replace(email ? `${SIGN_IN_PATH}?email=${encodeURIComponent(email)}` : SIGN_IN_PATH);
    });

  if (kept) return <AccountKept brandName={brandName} email={email} />;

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
      <BlockStack form gap="400">
        {form.banner}

        {email ? (
          <Text as="p" variant="bodyMd" tone="subdued">
            {t('invitation.for', { email })}
          </Text>
        ) : null}

        {offer?.role && (offer.wholeOrganization || offer.storeNames.length > 0) ? (
          <Text as="p" variant="bodyMd">
            {t(offer.wholeOrganization ? 'invitation.opens.organization' : 'invitation.opens.stores', {
              stores: offer.storeNames.join(', '),
              role: roleLabel(t, offer.role),
            })}
          </Text>
        ) : null}

        {holds ? (
          <AddressChoice holds={holds} value={choice} disabled={pending} onChange={setChoice} />
        ) : startsAfresh ? (
          <Banner tone="info" title={t('auth.startsAfresh.title')}>
            {t('auth.startsAfresh.why')}
          </Banner>
        ) : null}

        {needsPassword ? (
          <>
            <PersonNameFields
              firstName={firstName}
              lastName={lastName}
              disabled={pending}
              onFirstName={setFirstName}
              onLastName={setLastName}
            />
            <TextField
              label={t('auth.field.password')}
              type="password"
              value={password}
              autoComplete="new-password"
              disabled={pending}
              onChange={setPassword}
              helpText={t('auth.field.password.help', PASSWORD_LIMITS)}
            />
            <TextField
              label={t('auth.field.password.confirm')}
              type="password"
              value={confirm}
              autoComplete="new-password"
              disabled={pending}
              onChange={setConfirm}
              error={mismatch ? t('state.password.mismatch') : undefined}
            />
          </>
        ) : (
          <Text as="p" variant="bodyMd" tone="subdued">
            {/*
              * Somebody joining a second organisation already has a password.
              * Asking them to pick a new one would be a screen that changes a
              * credential they did not come here to change.
              */}
            {t('invitation.haveAccount')}
          </Text>
        )}

        <Button
          submit
          variant="primary"
          size="large"
          fullWidth
          loading={pending}
          disabled={needsPassword && (firstName.trim() === '' || password === '' || confirm === '')}
          onClick={submit}
        >
          {form.submitLabel(needsPassword ? 'invitation.setPassword' : 'invitation.accept')}
        </Button>
      </BlockStack>
    </AuthShell>
  );
}
