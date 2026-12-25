/**
 * Web · app/store/[handle]/layout.tsx
 * Everything under an active store renders inside the admin shell.
 *
 * This is also the gate: no session, no admin. It redirects to sign in with the
 * path being opened, so signing in returns you to where you were going rather
 * than to a home page you did not ask for.
 * Layer: web.
 */

import { publicContact, storeAddress } from '@deservefirst/config';
import { usableTimeZone } from '@deservefirst/contracts';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { ENTERED_COOKIE, signInUrl, storePickerUrl } from '../../../lib/auth-entry';
import { languageNames } from '../../../lib/local-choices';
import { elsewhereIn, isOpening } from '../../../lib/store-elsewhere';
import type { ReactNode } from 'react';

import { AdminShell } from '../../../components/AdminShell';
import { LanguageNames } from '../../../components/LanguageNames';
import { DraftsOf } from '../../../components/platform/DeviceDraft';
import { StoreIdentity } from '../../../components/StoreIdentity';
import { StoreTime } from '../../../components/StoreTime';
import { EnterAgain, StoreNotOpened } from '../../../components/EnterAgain';
import { KeepScreen } from '../../../components/KeepScreen';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { StoreSuspended } from '../../../components/platform/StoreSuspended';
import { OrganizationRefused } from '../../../components/security/OrganizationRefused';
import { AccountNotices, signedInPerson } from '../../../components/account/AccountNotices';
import { apiFetch } from '../../../lib/api';
import { storeNavigation, type StoreNavigation } from '../../../lib/navigation-read';
import { isNoAnswer } from '../../../lib/unreachable';
import { unreadMessages } from '../../../lib/unread-messages';
import { waitingComments } from '../../../lib/waiting-comments';
import { readSession } from '../../../lib/stores';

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
    // simply not one of theirs, and the store list is where that is said.
    redirect(storePickerUrl(`/store/${handle}`));
  }

  // The API refuses every call in a suspended store; this says so once, instead
  // of a frame around a screenful of refusals.
  if (store.status === 'paused') {
    return <StoreSuspended name={store.name} support={publicContact(process.env).support} hasOthers={session.stores.length > 1} />;
  }

  // A rule of its organization this visit does not meet. The API refuses every
  // call; without this the store would be entered again and again.
  if (session.refused?.storeId === store.id) {
    return <OrganizationRefused name={store.name} refused={session.refused} hasOthers={session.stores.length > 1} />;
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
   *
   * A page that is already open is left as it is and says so: something may be
   * typed in it, and a redirect inside an open page never arrives (F20).
   */
  const elsewhere = elsewhereIn(session, (await headers()).get('x-df-path') ?? `/store/${handle}`);
  if (elsewhere) {
    if (!(await isOpening())) {
      return <KeepScreen instead={<EnterAgain to={elsewhere.enter} />} elsewhere={{ id: elsewhere.id, name: elsewhere.name }} />;
    }
    // Entered a moment ago and still not in it: asking again would go round and round.
    if ((await cookies()).get(ENTERED_COOKIE)?.value === store.id) {
      return <StoreNotOpened name={store.name} to={elsewhere.enter} />;
    }
    redirect(elsewhere.enter);
  }

  let navigation: StoreNavigation = { contributed: [], access: [] };
  let navigationUnread = false;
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
    navigation = await storeNavigation();
  } catch (error) {
    // The shell must render even when the API is down. The menu then says that
    // it could not be read, instead of looking like a store that has nothing.
    navigationUnread = isNoAnswer(error);
  }

  const [messages, comments, person] = await Promise.all([
    unreadMessages(session.permissions),
    waitingComments(session.permissions),
    signedInPerson(),
  ]);

  const shell = (
    <AdminShell
      handle={handle}
      storeName={store.name}
      stores={session.stores}
      contributed={navigation.contributed}
      navigationUnread={navigationUnread}
      // The grants the session actually carries, so a nav entry the person
      // cannot open is not shown to them at all.
      permissions={session.permissions}
      access={navigation.access}
      counts={{ messages }}
      waiting={{ messages, comments }}
      person={person}
    >
      {/* Above the screen rather than inside it, so it is on every page until
          it is dealt with, and no screen has to remember to render it. */}
      <AccountNotices />
      <StoreTime clock={{ timeZone: usableTimeZone(store.timeZone), locale: session.locale ?? 'en' }}>
        <LanguageNames names={languageNames(session.locale ?? 'en')}>
          <StoreIdentity name={store.name} address={storeAddress(handle, process.env)}>
            <DraftsOf person={session.userId} store={store.id}>{children}</DraftsOf>
          </StoreIdentity>
        </LanguageNames>
      </StoreTime>
    </AdminShell>
  );
  return <KeepScreen screen={shell} />;
}
