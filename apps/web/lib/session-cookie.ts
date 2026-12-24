/**
 * Web · lib/session-cookie.ts
 * Hands a session cookie the API has just renewed on to the browser.
 *
 * The API answers this server and not the browser, so its Set-Cookie would stop
 * here. Without it somebody who changes their password is signed out by doing so.
 * Layer: web/lib.
 */

import { cookies } from 'next/headers';

import { SESSION_COOKIE } from './auth-entry';

/** This browser's session, in the form the API expects it. */
export async function sentSession(): Promise<string | undefined> {
  const session = (await cookies()).get(SESSION_COOKIE);
  return session ? `df_session=${session.value}` : undefined;
}

export async function adoptRenewedSession(header: string | null): Promise<void> {
  const value = /df_session=([^;]*)/.exec(header ?? '')?.[1];
  if (!value) return;
  (await cookies()).set(SESSION_COOKIE, decodeURIComponent(value), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });
}
