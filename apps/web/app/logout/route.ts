/**
 * Web · app/logout/route.ts
 * Signing out.
 *
 * A ROUTE HANDLER, for the same reason /enter is one: signing out clears an
 * httpOnly cookie, and a cookie cannot be set or cleared during a page render.
 *
 * GET rather than POST, deliberately: a form on every screen that offers it
 * would need JavaScript, and would fail exactly when something is already
 * wrong. `middleware.ts` turns away a visit another website caused, so a link or
 * a picture on a store's page does not sign anybody out.
 * Layer: web.
 */

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { SIGNED_OUT_COOKIE } from '../../lib/device-drafts';
import { signOut } from '../actions/auth';

export async function GET() {
  await signOut();
  (await cookies()).set(SIGNED_OUT_COOKIE, '1', { path: '/', sameSite: 'lax' });
  redirect('/lookup');
}
