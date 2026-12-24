/**
 * Web · app/lookup/page.tsx
 * "Does this address have an account?" — and the password, when it does.
 *
 * Both live here because both ask the same question: identify yourself. Which
 * of the two is being asked is the FLOW's business, not the URL's, so the
 * address bar carries only `?rid=` and the server says what to draw.
 *
 * That is what makes a reload mid-flow work. It is also what stops the URL
 * lying: if the flow has moved on to signup, this redirects there rather than
 * rendering a password box that would be refused, and somebody who is already
 * signed in is sent on, so Back never shows a form with nothing left to do.
 * Layer: web.
 */

import { RedirectType, redirect } from 'next/navigation';

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { EmailStep } from '../../components/auth/EmailStep';
import { ForgetKeptText } from '../../components/auth/ForgetKeptText';
import { MfaStep } from '../../components/auth/MfaStep';
import { PasswordStep } from '../../components/auth/PasswordStep';
import { apiFetch, refusal } from '../../lib/api';
import { afterSignInUrl, safeReturnPath } from '../../lib/auth-entry';
import { resumeFlow, type FlowIntent } from '../../lib/auth-flow';
import { signInOffer } from '../../lib/sign-in-methods';
import { readSession } from '../../lib/stores';

/** Whether the address somebody is asked to sign in with is the one signed in. */
async function isSignedInAs(email: string): Promise<boolean> {
  const me = await apiFetch<{ email: string }>('/auth/me').catch(() => null);
  return me?.data.email.toLowerCase() === email.toLowerCase();
}

export default async function LookupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === 'string' ? (params[key] as string) : undefined);

  const returnPath = safeReturnPath(one('returnPath')) ?? '/';
  /** Set by an invitation just accepted, which may not be for whoever is signed in. */
  const email = one('email');
  const intent: FlowIntent = one('intent') === 'partner' ? 'partner' : 'store';
  const rid = one('rid');

  if (rid) {
    const resumed = await resumeFlow(rid, '/lookup', returnPath);
    if (resumed.kind === 'noAnswer') return <AuthNoAnswer refusal={resumed.refusal} />;
    if (resumed.kind === 'elsewhere') redirect(resumed.url, RedirectType.replace);
    const { flow } = resumed;

    /**
     * The two-step challenge lives here too. It is still "identify yourself",
     * and giving it its own URL would put a page in the address bar that only
     * ever renders mid-flow.
     */
    if (flow.step === 'mfa') {
      return <MfaStep rid={flow.rid} returnPath={returnPath} />;
    }

    if (flow.step === 'password' && flow.email) {
      return <PasswordStep rid={flow.rid} email={flow.email} returnPath={returnPath} />;
    }
  } else {
    const read = await readSession();
    // Asked to sign in, somebody who is signed in would try passwords for nothing.
    if (read.kind === 'failed') {
      const { message, messageValues } = refusal(read.error);
      return <AuthNoAnswer refusal={{ ok: false, error: message, params: messageValues, retry: true }} />;
    }
    if (read.kind === 'session' && (!email || (await isSignedInAs(email)))) {
      redirect(afterSignInUrl(returnPath), RedirectType.replace);
    }
  }

  const { methods, accounts } = await signInOffer('login', intent);

  return (
    <>
      <ForgetKeptText />
      <EmailStep
        returnPath={returnPath}
        intent={intent}
        methods={methods}
        invitedOnly={accounts === 'invited'}
        initialEmail={email ?? ''}
        startedAgain={one('again') !== undefined}
      />
    </>
  );
}
