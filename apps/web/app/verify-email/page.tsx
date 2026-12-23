/**
 * Web · app/verify-email/page.tsx
 * The destination of a confirmation email.
 *
 * REDEEMED ON THE SERVER, during this render, rather than by a button the
 * reader has to press. The link IS the consent — they already clicked it in
 * their mail client — and a second "confirm" step only exists to be abandoned.
 *
 * The consequence is that a mail client which pre-fetches links will burn the
 * token. That is acceptable here and would not be for a destructive action:
 * the worst case is somebody arriving at an already-verified address, which is
 * the outcome they wanted anyway.
 *
 * **B82-028.** The route redeems; `VerifyEmailScreen` says the words. This file
 * cannot call `useTranslate` — it is a page, not a component — which is why its
 * `pageNote` and its body were English on a French seat, and why the fix is a
 * client component rather than anything in the design system.
 * Layer: web.
 */

import { AuthNoAnswer } from '../../components/auth/AuthNoAnswer';
import { VerifyEmailScreen } from '../../components/auth/VerifyEmailScreen';
import { verifyEmail } from '../actions/auth';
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
    ? await verifyEmail(token)
    : { ok: false as const, error: 'auth.linkIncomplete.sub', retry: false };

  if (!result.ok && result.retry) return <AuthNoAnswer title="auth.confirmEmail" refusal={result} />;

  return (
    <VerifyEmailScreen
      brandName={platformName}
      confirmed={result.ok}
      reason={result.ok ? undefined : result.error}
    />
  );
}
