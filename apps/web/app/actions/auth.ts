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

import { cookies } from 'next/headers';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';
const SESSION_COOKIE = 'df_session';

export interface SignInResult {
  readonly ok: boolean;
  readonly step?: string;
  readonly rid?: string;
  readonly email?: string | null;
  /** Where the browser should go next, built from the step the server chose. */
  readonly nextUrl?: string;
  readonly stores?: readonly { id: string; handle: string; name: string }[];
  readonly error?: string;
}

/** Copies a Set-Cookie the API issued into this response. */
async function adoptSessionCookie(header: string | null): Promise<void> {
  if (!header) return;
  const value = /df_session=([^;]*)/.exec(header)?.[1];
  if (value === undefined) return;

  const jar = await cookies();
  if (value === '') {
    jar.delete(SESSION_COOKIE);
    return;
  }
  jar.set(SESSION_COOKIE, decodeURIComponent(value), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });
}

/** One POST for every step; the server decides which step it was. */
async function postLogin(payload: Record<string, unknown>): Promise<SignInResult> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const body = await response.json();
  if (body.errors?.length) return { ok: false, error: body.errors[0].detail };

  await adoptSessionCookie(response.headers.get('set-cookie'));
  return {
    ok: true,
    step: body.data.step,
    rid: body.data.rid,
    email: body.data.email ?? null,
    stores: body.data.stores,
  };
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
): Promise<SignInResult> {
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
}): Promise<SignInResult> {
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

export async function signIn(email: string, password: string, rid?: string): Promise<SignInResult> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(rid ? { rid, email, password } : { email, password }),
    cache: 'no-store',
  });

  const body = await response.json();
  if (body.errors?.length) {
    // The API says "incorrect email or password" without saying which. Passing
    // it through unchanged keeps it that way — narrowing it here would turn the
    // login form into an account-existence oracle.
    return { ok: false, error: body.errors[0].detail };
  }

  await adoptSessionCookie(response.headers.get('set-cookie'));
  return {
    ok: true,
    step: body.data.step,
    rid: body.data.rid,
    stores: body.data.stores,
  };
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

export async function chooseStore(storeId: string): Promise<{ ok: boolean; error?: string }> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE);

  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/switch-store`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(session ? { cookie: `${SESSION_COOKIE}=${session.value}` } : {}),
    },
    body: JSON.stringify({ storeId }),
    cache: 'no-store',
  });

  const body = await response.json();
  return body.errors?.length ? { ok: false, error: body.errors[0].detail } : { ok: true };
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE);

  await fetch(`${BASE_URL}/${API_VERSION}/auth/logout`, {
    method: 'POST',
    headers: session ? { cookie: `${SESSION_COOKIE}=${session.value}` } : {},
    cache: 'no-store',
  });

  // Cleared locally too: the server has revoked it, and leaving it in the jar
  // means every later request carries a cookie that can only ever fail.
  jar.delete(SESSION_COOKIE);
}

/**
 * Starts a password reset.
 *
 * Always reports success, because the API always answers the same way. Passing
 * a real result through here would let a screen branch on it and undo the whole
 * point — see the API's requestPasswordReset.
 */
export async function requestPasswordReset(email: string): Promise<{ ok: true; message: string }> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/forgot-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email }),
    cache: 'no-store',
  });

  const body = await response.json().catch(() => null);
  return {
    ok: true,
    message:
      body?.data?.message ?? 'If that address has an account, a reset link is on its way.',
  };
}

export async function resetPassword(input: {
  token: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/reset-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
    cache: 'no-store',
  });

  const body = await response.json();
  return body.errors?.length ? { ok: false, error: body.errors[0].detail } : { ok: true };
}

export async function verifyEmail(token: string): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/verify-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token }),
    cache: 'no-store',
  });

  const body = await response.json();
  return body.errors?.length ? { ok: false, error: body.errors[0].detail } : { ok: true };
}

/**
 * Accepting an invitation.
 *
 * Unauthenticated on purpose, exactly like `verifyEmail`: the person following
 * this link has no seat yet, so requiring a session would mean the link only
 * works for somebody who already has what it is offering.
 */
export async function previewInvitation(token: string): Promise<{
  ok: boolean;
  organizationName?: string;
  email?: string | null;
  needsPassword?: boolean;
  error?: string;
}> {
  const response = await fetch(
    `${BASE_URL}/${API_VERSION}/auth/invitations/preview?token=${encodeURIComponent(token)}`,
    { cache: 'no-store' },
  );
  const body = await response.json();
  return body.errors?.length
    ? { ok: false, error: body.errors[0].detail }
    : { ok: true, ...body.data };
}

export async function acceptInvitation(
  token: string,
  password?: string,
): Promise<{ ok: boolean; organizationName?: string; error?: string }> {
  const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/invitations/accept`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, password }),
    cache: 'no-store',
  });

  const body = await response.json();
  return body.errors?.length
    ? { ok: false, error: body.errors[0].detail }
    : { ok: true, organizationName: body.data?.organizationName };
}

/** The two-step code at sign-in. Part of the login flow, so it carries the rid. */
export async function submitMfaCode(input: {
  rid: string;
  code: string;
  useRecoveryCode?: boolean;
}): Promise<SignInResult> {
  return postLogin({
    rid: input.rid,
    code: input.code,
    ...(input.useRecoveryCode ? { useRecoveryCode: true } : {}),
  });
}
