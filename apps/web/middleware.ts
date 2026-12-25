/**
 * Web · middleware.ts
 * The auth gate, at the only layer that can see the whole URL.
 *
 * THIS IS WHY IT EXISTS. The gate used to live in
 * `app/store/[handle]/layout.tsx`, and an App Router layout is not given the
 * segments below it — it knows `/store/{handle}` and nothing more. So a
 * logged-out visit to `/store/{handle}/products/{id}` was sent to sign in with
 * `returnPath=/store/{handle}`, and after signing in somebody landed on the
 * store home wondering where the product had gone. The file header claimed the
 * full path was preserved; the code could not have done it (gap B01-001).
 *
 * Middleware runs on the request, so it has the path, the query and nothing
 * guessed.
 *
 * WHAT THIS IS NOT: it is not the authorisation check. It looks for a session
 * COOKIE and no further — it has no signing secret and no database, and a gate
 * that judged validity here would be a second opinion able to disagree with the
 * real one. Pages and layouts still resolve the session properly and still
 * check membership; this only decides whether it is worth asking. A forged
 * cookie buys nothing but a page that redirects a moment later.
 * Layer: web.
 */

import { adminOrigins } from '@deservefirst/config';
import { movedAddress } from '@deservefirst/contracts';
import { NextResponse, type NextRequest } from 'next/server';

import { SESSION_COOKIE, signInUrl } from './lib/auth-entry';
import { verdictOn } from './lib/own-requests';

/**
 * Prefixes that require somebody signed in.
 *
 * Listed once, here, rather than repeated as a redirect in each layout — which
 * is how the two entry points drifted apart in the first place. `/enter` is
 * absent deliberately: it resolves a store from the session's own list and
 * already redirects properly when there is none.
 */
const PROTECTED = ['/store', '/store-create', '/partners', '/platform', '/organization', '/account', '/dashboard'];

/**
 * No exceptions, and `/partners/signup` is the one worth explaining.
 *
 * It looks like it should be public — it is where somebody with no account goes
 * to make one. It is not, and cannot be while it sits under
 * `app/partners/layout.tsx`: that layout gates the whole subtree and, like the
 * store layout, cannot see which child it is rendering. An exception here would
 * be overruled one layer down, and a list that claims an exemption it does not
 * get is the same kind of lie this batch exists to remove.
 *
 * Gating it is also the better behaviour today: this sees the real path, so
 * somebody sent to sign in comes back to `/partners/signup` rather than to
 * `/partners`, which is where the layout used to send them. Making it genuinely
 * public means restructuring the partner routes — Batch 03, not this one.
 */
function isProtected(pathname: string): boolean {
  return PROTECTED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Forwards the path this layer can see, for the layer that cannot.
 *
 * A layout is not given the segments below it, which is why the auth gate moved
 * here in the first place. The store layout has the same blindness and now has
 * a second reason to care about the full path: when the session is scoped to a
 * different store than the URL names, it has to send the merchant through
 * `/enter/{handle}` and back to where they were going — and "where they were
 * going" is exactly what it cannot see.
 *
 * This is NOT the gate creeping back into middleware. No session is resolved
 * and no judgement is made here; a header is copied from a request that already
 * contains it, and the layout still decides everything.
 */
function withPath(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set('x-df-path', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return { request: { headers } };
}

/**
 * Where the browser thinks it is, for building a redirect.
 *
 * Not `request.url`: once the server is told which address to listen on, that
 * is the address in it, and behind a proxy a redirect would send people to
 * `localhost` on their own machine.
 */
function origin(request: NextRequest): string {
  const host = request.headers.get('host');
  if (!host) return request.url;
  // Known without a proxy's word, when the host is an address we were given.
  const ours = [...adminOrigins(process.env)].find((address) => new URL(address).host === host);
  if (ours) return ours;
  const forwarded = request.headers.get('x-forwarded-proto');
  const secure = forwarded ? forwarded === 'https' : request.nextUrl.protocol === 'https:';
  return `${secure ? 'https' : 'http'}://${host}`;
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const verdict = verdictOn({ method: request.method, pathname, headers: request.headers });
  if (verdict === 'refused') return new NextResponse(null, { status: 403 });
  if (verdict === 'home') return NextResponse.redirect(new URL('/', origin(request)));

  /**
   * A moved admin path is canonicalised BEFORE the auth gate, deliberately.
   *
   * Gating first would work, but the `returnPath` it saved would be the old
   * URL — so somebody signing in would be sent back to a path that immediately
   * redirects again, and any link they copied out of the address bar would be
   * the dead one. Canonicalising first means everything downstream, sign-in
   * included, only ever sees the current URL.
   *
   * 308 rather than 307: the move is permanent, and a permanent status is what
   * lets a browser and a crawler stop asking.
   */
  const canonical = movedAddress(`${pathname}${search}`);
  if (canonical) return NextResponse.redirect(new URL(canonical, origin(request)), 308);

  if (!isProtected(pathname)) return NextResponse.next(withPath(request));
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next(withPath(request));

  /**
   * The FULL path, query included.
   *
   * Taken from the request rather than rebuilt, so there is nothing to
   * truncate. A filtered product list is a different destination from the list,
   * and dropping the query would land somebody somewhere they did not ask for.
   */
  const returnPath = `${pathname}${search}`;

  return NextResponse.redirect(new URL(signInUrl(returnPath), origin(request)));
}

export const config = {
  /**
   * Everything except Next's own assets and the public files.
   *
   * Matching broadly and deciding in code keeps the list of protected prefixes
   * in one readable place; a matcher clever enough to encode them would be a
   * second source of truth written in a pattern language.
   *
   * `uploads/` is out because the framework keeps only the first ten megabytes
   * of a body middleware has seen. That route makes its own session check.
   */
  matcher: ['/((?!_next/static|_next/image|favicon.ico|brand/|assets/|uploads/).*)'],
};
