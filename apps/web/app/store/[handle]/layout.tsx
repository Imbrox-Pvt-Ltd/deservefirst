/**
 * Web · app/store/[handle]/layout.tsx
 * Everything under an active store renders inside the admin shell.
 *
 * This is also the gate: no session, no admin. It redirects to sign in with the
 * path being opened, so signing in returns you to where you were going rather
 * than to a home page you did not ask for.
 * Layer: web.
 */

import { publicContact } from '@deservefirst/config';
import { usableTimeZone } from '@deservefirst/contracts';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { signInUrl } from '../../../lib/auth-entry';
import { languageNames } from '../../../lib/local-choices';
import { storeEntryDecision } from '../../../lib/store-entry';
import type { ReactNode } from 'react';

import { AdminShell } from '../../../components/AdminShell';
import { LanguageNames } from '../../../components/LanguageNames';
import { DraftsOf } from '../../../components/platform/DeviceDraft';
import { StoreTime } from '../../../components/StoreTime';
import { KeepScreen } from '../../../components/KeepScreen';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { StoreSuspended } from '../../../components/platform/StoreSuspended';
import { VerifyEmailNotice } from '../../../components/account/VerifyEmailNotice';
import { apiFetch } from '../../../lib/api';
import { moduleAccess } from '../../../lib/module-access';
import { unreadMessages } from '../../../lib/unread-messages';
import { readSession } from '../../../lib/stores';
import type { NavigationDto } from '../../../lib/types';

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <KeepScreen instead={<SessionUnreadable error={read.error} />} />;

  /**
   * The middleware owns the return path, because it is the only layer that can
   * see one. A layout is not given the segments below it, so anything built
   * here would be `/store/{handle}` — which is what this file used to send,
   * while its header claimed otherwise (gap B01-001).
   *
   * Still checked, and deliberately: middleware sees a cookie, not a session.
   * This is where an expired or forged one is actually caught.
   */
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;

  const store = session.stores.find((entry) => entry.handle === handle);
  if (!store) {
    // A store this person is not a member of is not "forbidden" here — it is
    // simply not one of theirs, and the sign-in screen is where they choose.
    redirect('/');
  }

  // The API refuses every call in a suspended store; this says so once, instead
  // of a frame around a screenful of refusals.
  if (store.status === 'paused') {
    return <StoreSuspended name={store.name} support={publicContact(process.env).support} hasOthers={session.stores.length > 1} />;
  }

  /**
   * The URL names one store; the session is scoped to another. Refuse to render.
   *
   * This was a live bug and a bad one (B17-005). The store switcher rewrote the
   * URL and nothing else, so the chrome read the handle out of the path and
   * painted "Acme India" while every screen underneath asked the API with a
   * session still scoped to Acme US — and got US products. A merchant looking
   * at a list captioned "12 products" under an Indian store's name was reading
   * another country's catalogue, with no way to tell.
   *
   * Membership was checked above and passed: this person may open both stores.
   * That is what made it invisible to every permission check — nothing was
   * leaked to anyone not entitled to it. The lie was on the LABEL, and a label
   * is what a merchant acts on.
   *
   * The cure is to go through the door rather than around it. `/enter/{handle}`
   * is the one place that can reissue the scoped session cookie, and it carries
   * the merchant back to the page they asked for.
   */
  const entry = storeEntryDecision({
    sessionStoreId: session.storeId,
    storeId: store.id,
    handle,
    path: (await headers()).get('x-df-path'),
  });
  if (entry.kind === 'enter') redirect(entry.url);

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
    /**
     * This shell's own entries only — asked for, not filtered afterwards.
     *
     * The rule used to live here, in all three shells, because of the day it
     * was missing from this one: every `surface: 'partner'` contribution
     * reached the MERCHANT's rail, so Sales and Themes rendered in a shop's
     * admin pointing at `/partners/:partnerId/…` with the placeholder never
     * substituted. Three copies of a rule is three chances to lose it, and a
     * fourth consumer would have started from the broken default.
     *
     * The API answers for one shell now, through a registered `admin.menu`
     * filter (**B-HOOK-001**). Absent still means `store` — decided there.
     */
    const response = await apiFetch<NavigationDto[]>('/platform/navigation?shell=store');
    contributed = response.data;
  } catch {
    // The shell must render even when the API is down — a merchant seeing an
    // empty nav is better than a merchant seeing a stack trace.
  }

  const shell = (
    <AdminShell
      handle={handle}
      storeName={store.name}
      stores={session.stores}
      contributed={contributed}
      // The grants the session actually carries, so a nav entry the person
      // cannot open is not shown to them at all.
      permissions={session.permissions}
      access={await moduleAccess()}
      counts={{ messages: await unreadMessages(session.permissions) }}
    >
      {/* Above the screen rather than inside it, so it is on every page until
          it is dealt with, and no screen has to remember to render it. */}
      {unverifiedEmail ? (
        <div style={{ padding: '16px 20px 0' }}>
          <VerifyEmailNotice email={unverifiedEmail} />
        </div>
      ) : null}
      <StoreTime clock={{ timeZone: usableTimeZone(store.timeZone), locale: session.locale ?? 'en' }}>
        <LanguageNames names={languageNames(session.locale ?? 'en')}>
          <DraftsOf person={session.userId} store={store.id}>{children}</DraftsOf>
        </LanguageNames>
      </StoreTime>
    </AdminShell>
  );
  return <KeepScreen screen={shell} />;
}
