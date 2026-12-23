'use server';

/**
 * Web · app/actions/auth.ts
 * Signing in and out, from the server.
 *
 * The API sets an httpOnly cookie, which the browser cannot read and this
 * action must therefore forward by hand — that is the cost of a cookie a script
 * cannot steal, and it is worth paying.
 * Layer: web/actions.
 */

import { cookies, headers } from 'next/headers';

import { askAuth, type AuthRefusal } from '../../lib/auth-call';
import { FORMER_SESSION_COOKIE, SESSION_COOKIE } from '../../lib/auth-entry';
import { browserLocale } from '../../lib/unreachable';

const COOKIE = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure: process.env.NODE_ENV === 'production',
} as const;

export interface SignInResult {
  readonly ok: true;
  readonly step?: string;
  readonly rid?: string;
  readonly email?: string | null;
  /** Where the browser should go next, built from the step the server chose. */
  readonly nextUrl?: string;
  readonly stores?: readonly { id: string; handle: string; name: string }[];
}

/** Copies a Set-Cookie the API issued into this response. */
async function adoptSessionCookie(header: string | null): Promise<void> {
  if (!header) return;
  const value = /df_session=([^;]*)/.exec(header)?.[1];
  if (value === undefined) return;

  if (value === '') return forgetSession();
  await dropFormerCookie();
  (await cookies()).set(SESSION_COOKIE, decodeURIComponent(value), COOKIE);
}

/** Set and not deleted: a browser ignores a `__Host-` cookie that is not Secure. */
async function forgetSession(): Promise<void> {
  await dropFormerCookie();
  (await cookies()).set(SESSION_COOKIE, '', { ...COOKIE, maxAge: 0 });
}

/** Nothing reads the name used before, and what it holds may still be a valid session. */
async function dropFormerCookie(): Promise<void> {
  if (SESSION_COOKIE !== FORMER_SESSION_COOKIE) (await cookies()).delete(FORMER_SESSION_COOKIE);
}

/** One POST for every step; the server decides which step it was. */
async function postLogin(payload: Record<string, unknown>): Promise<SignInResult | AuthRefusal> {
  // A refused password arrives as "incorrect email or password" and stays that
  // vague: narrowing it here would turn the form into an account-existence oracle.
  const answer = await askAuth<Omit<SignInResult, 'ok'>>('/auth/login', { body: payload });
  if (!answer.ok) return answer;

  await adoptSessionCookie(answer.setCookie);
  const { step, rid, email = null, stores } = answer.data;
  return { ok: true, step, rid, email, stores };
}

/**
 * Does this address have an account?
 *
 * Answered by the server, which mints the flow the later steps run inside — so
 * the browser never decides which step comes next, it only reports what was
 * typed. See the API's `submitLookup` for what this deliberately discloses.
 */
export async function lookupEmail(
  email: string,
  returnPath: string,
  intent: 'store' | 'partner' = 'store',
): Promise<SignInResult | AuthRefusal> {
  const result = await postLogin({ email, returnPath, intent });
  if (!result.ok || !result.rid) return result;

  /**
   * The URL is built HERE, from the step the server chose, so the address bar
   * and the flow cannot disagree. `signup_strategy` names the sign-in method
   * and matches its id in the registry.
   */
  const params = new URLSearchParams({ rid: result.rid });
  if (returnPath && returnPath !== '/') params.set('returnPath', returnPath);

  if (result.step === 'signup') {
    params.set('signup_strategy', 'password');
    return { ...result, nextUrl: `/signup?${params.toString()}` };
  }
  return { ...result, nextUrl: `/lookup?${params.toString()}` };
}

/** Creates the account for the address the lookup already cleared. */
export async function createAccount(input: {
  rid: string;
  password: string;
  firstName: string;
  lastName: string;
  /** ISO 3166-1 alpha-2. Absent for the partner flow, which does not ask. */
  country?: string;
}): Promise<SignInResult | AuthRefusal> {
  // `newPassword`, not `password`: the API reads the two as different steps,
  // and the email is taken from the flow rather than resent from here.
  return postLogin({
    rid: input.rid,
    newPassword: input.password,
    firstName: input.firstName,
    lastName: input.lastName,
    ...(input.country ? { country: input.country } : {}),
  });
}

export async function signIn(
  email: string,
  password: string,
  rid?: string,
): Promise<SignInResult | AuthRefusal> {
  return postLogin(rid ? { rid, email, password } : { email, password });
}

/**
 * Rescopes the session, for the route handler that enters a store.
 *
 * Separate from `chooseStore` only in that it throws rather than returning a
 * result — a route handler has no screen to show an error on, and swallowing
 * the failure would redirect into a store the session cannot read.
 */
export async function scopeSessionToStore(storeId: string): Promise<void> {
  const result = await chooseStore(storeId);
  if (!result.ok) throw new Error(result.error ?? 'Could not open that store');
}

/** This browser's session, in the form the API expects it. */
async function sessionCookie(): Promise<string | undefined> {
  const session = (await cookies()).get(SESSION_COOKIE);
  return session ? `df_session=${session.value}` : undefined;
}

export async function chooseStore(storeId: string): Promise<{ ok: true } | AuthRefusal> {
  const answer = await askAuth('/auth/switch-store', { body: { storeId }, cookie: await sessionCookie() });
  return answer.ok ? { ok: true } : answer;
}

export async function signOut(): Promise<void> {
  // Whatever the answer is: somebody leaving a shared computer must not be kept
  // signed in on it because the server was busy.
  await askAuth('/auth/logout', { cookie: await sessionCookie() });

  // Cleared locally too: the server has revoked it, and leaving it in the jar
  // means every later request carries a cookie that can only ever fail.
  await forgetSession();
}

export async function resetPassword(input: {
  token: string;
  password: string;
}): Promise<{ ok: true } | AuthRefusal> {
  const answer = await askAuth('/auth/reset-password', { body: input });
  return answer.ok ? { ok: true } : answer;
}

export async function verifyEmail(token: string): Promise<{ ok: true } | AuthRefusal> {
  const answer = await askAuth('/auth/verify-email', { body: { token } });
  return answer.ok ? { ok: true } : answer;
}

/**
 * Accepting an invitation.
 *
 * Unauthenticated on purpose, exactly like `verifyEmail`: the person following
 * this link has no seat yet, so requiring a session would mean the link only
 * works for somebody who already has what it is offering.
 */
export async function previewInvitation(token: string): Promise<
  | { ok: true; organizationName?: string; email?: string | null; needsPassword?: boolean }
  | AuthRefusal
> {
  const answer = await askAuth<{
    organizationName?: string;
    email?: string | null;
    needsPassword?: boolean;
  }>(`/auth/invitations/preview?token=${encodeURIComponent(token)}`, { method: 'GET' });
  return answer.ok ? { ok: true, ...answer.data } : answer;
}

export interface InvitationOffer {
  readonly storeNames: readonly string[];
  readonly role: { readonly name: string; readonly preset: string | null; readonly system: boolean } | null;
  readonly wholeOrganization: boolean;
}

/** What the link would open. Null when that cannot be said, which stops nobody joining. */
export async function invitationOffer(token: string): Promise<InvitationOffer | null> {
  const answer = await askAuth<InvitationOffer>(
    `/auth/invitations/preview?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  return answer.ok ? answer.data : null;
}

/** Unauthenticated: the link is the credential, and the person has no seat yet. */
export async function joinByInvitation(input: {
  token: string;
  password?: string;
  firstName?: string;
  lastName?: string;
}): Promise<{ ok: true } | AuthRefusal> {
  // The language they just read the page in is the one their admin opens in.
  const locale = browserLocale((await headers()).get('accept-language'));
  const answer = await askAuth('/auth/invitations/accept', { body: { ...input, locale } });
  return answer.ok ? { ok: true } : answer;
}

/** The two-step code at sign-in. Part of the login flow, so it carries the rid. */
export async function submitMfaCode(input: {
  rid: string;
  code: string;
  useRecoveryCode?: boolean;
}): Promise<SignInResult | AuthRefusal> {
  return postLogin({
    rid: input.rid,
    code: input.code,
    ...(input.useRecoveryCode ? { useRecoveryCode: true } : {}),
  });
}
