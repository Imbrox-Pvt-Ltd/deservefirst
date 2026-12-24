'use server';

/**
 * Web · app/actions/confirm-address.ts
 * The questions behind a mailed link that may be the first proof of an address.
 *
 * The session of this browser is sent along: a sign-up letter opened where the
 * sign-up happened confirms by itself, and anywhere else asks for its password.
 * Layer: web/actions.
 */

import { cookies, headers } from 'next/headers';

import { askAuth, type AuthRefusal } from '../../lib/auth-call';
import { SESSION_COOKIE } from '../../lib/auth-entry';
import { browserLocale } from '../../lib/unreachable';

export async function confirmAddress(input: {
  token: string;
  password?: string;
}): Promise<{ ok: true } | AuthRefusal> {
  const session = (await cookies()).get(SESSION_COOKIE);
  const answer = await askAuth('/auth/verify-email', {
    body: input,
    cookie: session ? `df_session=${session.value}` : undefined,
  });
  return answer.ok ? { ok: true } : answer;
}

/**
 * Whether a reset link gives the address to a new account.
 *
 * A link that is no longer good answers no: the form says why when it is sent,
 * and until then it is the ordinary form.
 */
export async function resetStartsAfresh(token: string): Promise<boolean> {
  const answer = await askAuth<{ startsAfresh: boolean }>(
    `/auth/reset-password/preview?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  return answer.ok && answer.data.startsAfresh;
}

/** With the language of the page: an account that starts here has none of its own yet. */
export async function setNewPassword(input: {
  token: string;
  password: string;
}): Promise<{ ok: true } | AuthRefusal> {
  const locale = browserLocale((await headers()).get('accept-language'));
  const answer = await askAuth('/auth/reset-password', { body: { ...input, locale } });
  return answer.ok ? { ok: true } : answer;
}
