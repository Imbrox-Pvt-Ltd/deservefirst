/**
 * Web · app/signup/page.tsx
 * Creating the account, for an address the lookup did not recognise.
 *
 * `?rid=` names the flow and `?signup_strategy=` names the method being used,
 * matching the captured reference. The strategy is not read as an instruction —
 * the server already decided this flow is at the signup step — it is there so
 * the URL describes what is happening, and so a future method (a passkey
 * signup) has a place to say which one it was.
 *
 * A bare /signup with no rid opens a fresh flow at the email step. That is the
 * "Start for free" entry point from marketing.
 * Layer: web.
 */

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { EmailStep } from '../../components/auth/EmailStep';
import { InvitedOnly } from '../../components/auth/InvitedOnly';
import { SignupStep } from '../../components/auth/SignupStep';
import { readFlow, urlForStep, type FlowIntent } from '../../lib/auth-flow';
import { countryOptions } from '../../lib/countries';
import { signInOffer } from '../../lib/sign-in-methods';
import { browserLocale } from '../../lib/unreachable';

export default async function SignupPage({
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
    if (!flow) redirect('/signup');
    if ('ok' in flow) return <AuthNoAnswer refusal={flow} />;

    // Not at signup — most often a flow whose lookup found an account, which
    // belongs on the password screen.
    if (flow.step !== 'signup') redirect(urlForStep(flow, returnPath));

    if (flow.email) {
      return (
        <SignupStep
          rid={flow.rid}
          email={flow.email}
          // From the FLOW, so it cannot be switched by editing the address bar.
          intent={flow.intent}
          returnPath={returnPath}
          countries={countryOptions(browserLocale((await headers()).get('accept-language')))}
        />
      );
    }
  }

  const { methods, accounts } = await signInOffer('signup', intent);
  if (accounts === 'invited') return <InvitedOnly />;

  return (
    <EmailStep returnPath={returnPath} intent={intent} methods={methods} initialEmail="" signingUp />
  );
}
