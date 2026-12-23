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

import { signInUrl } from '../../../lib/auth-entry';

import { PartnerStart } from '../../../components/partners/PartnerStart';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { readSession } from '../../../lib/stores';

export default async function PartnerSignupPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;

  // Back here afterwards, so the round trip through sign-in is invisible.
  if (read.kind === 'signedOut') redirect(signInUrl('/partners/signup', 'partner'));

  /**
   * The session summary carries no email today. Rather than widen it for one
   * line of copy, the screen says who is signed in without naming them — the
   * "Log out" escape is what actually matters if it is the wrong account.
   */
  return <PartnerStart />;
}
