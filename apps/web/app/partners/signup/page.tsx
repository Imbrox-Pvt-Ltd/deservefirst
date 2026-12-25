/**
 * Web · app/partners/signup/page.tsx
 * "How would you like to get started as a partner?"
 *
 * REQUIRES A SESSION. Per ADR 0005 the partner fork happens after an ordinary
 * account exists — the captured reference says "Logged in as …" on this very
 * screen. There is no such thing as signing up as a partner from nothing; you
 * sign up as a person, then attach an organisation.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { adminScreen } from '../../../lib/admin-screen';
import { signInUrl } from '../../../lib/auth-entry';

import { PartnerStart } from '../../../components/partners/PartnerStart';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { apiFetch } from '../../../lib/api';
import { readSession } from '../../../lib/stores';

export default adminScreen('/partners/signup', async function PartnerSignupPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;

  // Back here afterwards, so the round trip through sign-in is invisible.
  if (read.kind === 'signedOut') redirect(signInUrl('/partners/signup', 'partner'));

  /** Named, because "Log out" matters most to somebody in the wrong account. */
  let email: string | null = null;
  try {
    email = (await apiFetch<{ email: string }>('/auth/me')).data.email;
  } catch {
    // Without it the line says that somebody is signed in, and nothing more.
  }
  return <PartnerStart email={email} />;
});
