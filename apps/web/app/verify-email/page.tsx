/**
 * Web · app/verify-email/page.tsx
 * The destination of a confirmation email.
 *
 * REDEEMED ON THE SERVER, during this render, when it is opened in the browser
 * that signed up: the session there shows it is the same person, and a second
 * "confirm" step would only exist to be abandoned.
 *
 * ANYWHERE ELSE IT ASKS FOR THE PASSWORD. The link proves whose mailbox it is
 * and not who signed up, and those are two people when somebody typed an
 * address that is not theirs. A mail client that fetches links ahead has no
 * session either, so it no longer spends the link.
 *
 * **B82-028.** The route redeems; `VerifyEmailScreen` says the words. This file
 * cannot call `useTranslate` — it is a page, not a component — which is why its
 * `pageNote` and its body were English on a French seat, and why the fix is a
 * client component rather than anything in the design system.
 * Layer: web.
 */

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { VerifyEmailScreen } from '../../components/auth/VerifyEmailScreen';
import { ConfirmWithPassword } from '../../components/auth/ConfirmWithPassword';
import { confirmAddress } from '../actions/confirm-address';
import { platformName } from '../../lib/brand';

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';

  /**
   * A link with no token is the route's OWN refusal, so it travels as a key.
   * `auth.linkIncomplete.sub` already existed in both catalogues and said
   * exactly this — the route was writing its own English beside it.
   */
  const result = token
    ? await confirmAddress({ token })
    : { ok: false as const, error: 'auth.linkIncomplete.sub', retry: false };

  if (!result.ok && result.error === 'auth.confirm.password') {
    return <ConfirmWithPassword token={token} brandName={platformName} />;
  }

  if (!result.ok && result.retry) return <AuthNoAnswer title="auth.confirmEmail" refusal={result} />;

  return (
    <VerifyEmailScreen
      brandName={platformName}
      confirmed={result.ok}
      reason={result.ok ? undefined : result.error}
    />
  );
}
