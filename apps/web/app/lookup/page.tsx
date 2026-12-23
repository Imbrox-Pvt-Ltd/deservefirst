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
 * rendering a password box that would be refused.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { EmailStep } from '../../components/auth/EmailStep';
import { MfaStep } from '../../components/auth/MfaStep';
import { PasswordStep } from '../../components/auth/PasswordStep';
import { readFlow, urlForStep, type FlowIntent } from '../../lib/auth-flow';
import { signInOffer } from '../../lib/sign-in-methods';

export default async function LookupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === 'string' ? (params[key] as string) : undefined);

  const raw = one('returnPath');
  const returnPath = raw && raw.startsWith('/') ? raw : '/';
  const intent: FlowIntent = one('intent') === 'partner' ? 'partner' : 'store';
  const rid = one('rid');

  if (rid) {
    const flow = await readFlow(rid);

    // An expired or unknown rid: start again rather than show a dead form.
    if (!flow) redirect('/lookup');
    if ('ok' in flow) return <AuthNoAnswer refusal={flow} />;

    /**
     * The two-step challenge lives here too. It is still "identify yourself",
     * and giving it its own URL would put a page in the address bar that only
     * ever renders mid-flow.
     */
    if (flow.step === 'mfa') {
      return <MfaStep rid={flow.rid} returnPath={returnPath} />;
    }

    // The flow has moved past this page — send the browser where it belongs.
    if (flow.step !== 'lookup' && flow.step !== 'password') {
      redirect(urlForStep(flow, returnPath));
    }

    if (flow.step === 'password' && flow.email) {
      return <PasswordStep rid={flow.rid} email={flow.email} returnPath={returnPath} />;
    }
  }

  const { methods, accounts } = await signInOffer('login', intent);

  return (
    <EmailStep
      returnPath={returnPath}
      intent={intent}
      methods={methods}
      invitedOnly={accounts === 'invited'}
      initialEmail=""
    />
  );
}
