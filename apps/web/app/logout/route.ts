/**
 * Web · app/logout/route.ts
 * Signing out.
 *
 * A ROUTE HANDLER, for the same reason /enter is one: signing out clears an
 * httpOnly cookie, and a cookie cannot be set or cleared during a page render.
 *
 * GET rather than POST, deliberately, and the trade is worth naming. A GET
 * logout can be triggered by a link on another site — the classic complaint —
 * but the worst that does is sign somebody out, which is annoying rather than
 * dangerous, and it is the same thing the "Log out" menu item does. The
 * alternative is a form on every screen that wants to offer it, and a sign-out
 * that needs JavaScript is a sign-out that fails exactly when something is
 * already wrong.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { signOut } from '../actions/auth';

export async function GET() {
  await signOut();
  redirect('/lookup');
}
