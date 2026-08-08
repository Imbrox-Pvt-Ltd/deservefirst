/**
 * Web · app/store/[handle]/layout.tsx
 * Everything under an active store renders inside the admin shell.
 *
 * This is also the gate: no session, no admin. It redirects to sign in with the
 * path being opened, so signing in returns you to where you were going rather
 * than to a home page you did not ask for.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { signInUrl } from '../../../lib/auth-entry';
import type { ReactNode } from 'react';

import { AdminShell } from '../../../components/AdminShell';
import { VerifyEmailNotice } from '../../../components/account/VerifyEmailNotice';
import { apiFetch } from '../../../lib/api';
import { currentSession } from '../../../lib/stores';
import type { NavigationDto } from '../../../lib/types';

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const session = await currentSession();

  /**
   * The middleware owns the return path, because it is the only layer that can
   * see one. A layout is not given the segments below it, so anything built
   * here would be `/store/{handle}` — which is what this file used to send,
   * while its header claimed otherwise (gap B01-001).
   *
   * Still checked, and deliberately: middleware sees a cookie, not a session.
   * This is where an expired or forged one is actually caught.
   */
  if (!session) redirect(signInUrl());

  const store = session.stores.find((entry) => entry.handle === handle);
  if (!store) {
    // A store this person is not a member of is not "forbidden" here — it is
    // simply not one of theirs, and the sign-in screen is where they choose.
    redirect('/');
  }

  /**
   * Whether the address is confirmed. Read here rather than from the session,
   * because a session minted before somebody confirmed would keep telling them
   * to confirm.
   */
  let unverifiedEmail: string | null = null;
  try {
    const me = await apiFetch<{ email: string; emailVerified: boolean }>('/auth/me');
    if (me.data && !me.data.emailVerified) unverifiedEmail = me.data.email;
  } catch {
    // Never block the admin on this. An unreachable check means no banner,
    // which is the right failure: the notice is a nudge, not a gate.
  }

  let contributed: NavigationDto[] = [];
  try {
    const response = await apiFetch<NavigationDto[]>('/platform/navigation');
    /**
     * This shell's own entries only.
     *
     * The partner surface filters to `partner`; nothing filtered here, so every
     * `surface: 'partner'` contribution reached the MERCHANT's rail — Sales and
     * Themes rendered in a shop's admin, pointing at `/partners/:partnerId/…`
     * with the placeholder never substituted. Absent means `store`, because
     * every declaration written before surfaces existed meant this one.
     */
    contributed = response.data.filter(
      (item) => item.surface === undefined || item.surface === 'store',
    );
  } catch {
    // The shell must render even when the API is down — a merchant seeing an
    // empty nav is better than a merchant seeing a stack trace.
  }

  return (
    <AdminShell
      handle={handle}
      storeName={store.name}
      stores={session.stores}
      contributed={contributed}
      // The grants the session actually carries, so a nav entry the person
      // cannot open is not shown to them at all.
      permissions={session.permissions}
    >
      {/* Above the screen rather than inside it, so it is on every page until
          it is dealt with, and no screen has to remember to render it. */}
      {unverifiedEmail ? (
        <div style={{ padding: '16px 20px 0' }}>
          <VerifyEmailNotice email={unverifiedEmail} />
        </div>
      ) : null}
      {children}
    </AdminShell>
  );
}
