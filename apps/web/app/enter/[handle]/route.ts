/**
 * Web · app/enter/[handle]/route.ts
 * Scopes the session to a store, then sends you into it.
 *
 * A ROUTE HANDLER rather than a link or a server component, and the reason is
 * a hard constraint rather than a preference: scoping reissues an httpOnly
 * session cookie, and a cookie can only be set from an action or a route
 * handler — never during a page render.
 *
 * Its absence was a real bug. The store picker was a plain link: the URL
 * changed, the admin loaded, and every screen behind it asked the API for data
 * with a session scoped to nothing. It looked like a working navigation and
 * produced "this session is not scoped to a store" on every page. The same was
 * true of the shortcut taken when somebody has exactly one store, which is the
 * case nobody would have tested by hand.
 *
 * Being a GET is deliberate: this is how a person ENTERS a store, so it has to
 * work from a bookmark, from a link in an email, and with JavaScript off.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { safeReturnPath, signInUrl, storeHandleOf, storePickerUrl } from '../../../lib/auth-entry';

import { readSession } from '../../../lib/stores';
import { chooseStore } from '../../actions/auth';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  // A link to here is fetched as soon as it is on the screen. Looking at a list
  // of stores must not open one, and a click asks again without this header.
  if (request.headers.has('next-router-prefetch')) return new Response(null, { status: 204 });

  const { handle } = await params;
  const read = await readSession();
  // No answer is not "signed out"; the store's own frame offers Try again.
  if (read.kind === 'failed') redirect(`/store/${handle}`);
  const session = read.kind === 'session' ? read.session : null;

  if (!session) redirect(signInUrl(`/store/${handle}`));

  /**
   * The store is resolved from the SESSION's own list, never from the URL.
   * Taking an id from the path would let anyone scope themselves to a store by
   * guessing one — the handle is only a lookup key into what this person is
   * already allowed to open.
   */
  const store = session.stores.find((candidate) => candidate.handle === handle);
  // Named on the way, or the store list would open their only store instead.
  if (!store) redirect(storePickerUrl(`/store/${handle}`));


  /**
   * On to where they were actually going.
   *
   * Only when the path belongs to THIS store: scoping the session to one store
   * and then following a path into another would land somebody in a store the
   * session is not scoped to. Anything else falls back to the store home.
   */
  const asked = safeReturnPath(new URL(request.url).searchParams.get('returnPath'));
  const wanted = asked && storeHandleOf(asked) === handle ? asked : null;

  const opened = await chooseStore(store.id);
  // Not into the store: the session is not in it, so its frame would lead back here.
  if (!opened.ok && opened.retry) {
    redirect(`/enter/${handle}/busy${wanted ? `?returnPath=${encodeURIComponent(wanted)}` : ''}`);
  }
  if (!opened.ok) throw new Error(opened.error);
  redirect(wanted ?? `/store/${handle}`);
}
