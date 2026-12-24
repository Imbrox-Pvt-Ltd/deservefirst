/**
 * Web · lib/auth-entry.ts
 * Where an unauthenticated person is sent, and what may be sent with them.
 *
 * ONE canonical identity entry, named once. Before this, seven files spelled
 * `/login` or `/lookup` for themselves and the two disagreed: the store gate
 * sent people to `/login` while logging out landed them on `/lookup`, so a
 * bookmark and a redirect described different products. Changing the entry is
 * now one edit here rather than a search across the app.
 *
 * `returnPath` is where somebody was going before they were interrupted, and it
 * is UNTRUSTED: it arrives in a query string that anybody can write. Every
 * value passes `safeReturnPath` before it is stored or followed, so an open
 * redirect cannot be assembled out of it — see the rules there.
 *
 * Importable from the Edge runtime as well as the server: no Node built-ins, no
 * imports at all. The middleware gate depends on that.
 * Layer: web.
 */

/**
 * The canonical identity entry (ADR 0005, gap B01-003).
 *
 * `/login` still resolves — it redirects here, preserving its query — so old
 * links and bookmarks keep working rather than 404ing.
 */
export const SIGN_IN_PATH = '/lookup';

/**
 * The cookie whose presence means "there may be a session here".
 *
 * The gate only ever checks that it EXISTS. Whether it is valid is decided by
 * the API, which holds the signing secret; the middleware has neither the
 * secret nor a database, and a gate that pretended to judge would be a second
 * opinion that can disagree with the real one.
 *
 * `__Host-` is a promise the browser keeps: only this exact host can have set
 * it. Without that, a store under the same parent domain can plant a session of
 * its own choosing here, and a merchant works in somebody else's account.
 * Browsers want HTTPS for it, so development does without.
 */
export const SESSION_COOKIE =
  process.env.NODE_ENV === 'production' ? '__Host-df_session' : 'df_session';

/** The name it had before, cleared at the next sign-in or sign-out. */
export const FORMER_SESSION_COOKIE = 'df_session';

/**
 * A `returnPath` that is safe to redirect to, or null.
 *
 * Same-origin, absolute-path only. Each rule below closes a way to leave this
 * site while looking like an internal link:
 *
 * - must start with `/` — anything else is a relative or absolute foreign URL
 * - must NOT start with `//` — `//evil.example` is protocol-relative and a
 *   browser reads it as a different host entirely
 * - must NOT start with `/\` — some browsers normalise the backslash to `/`,
 *   which makes `/\evil.example` protocol-relative after the fact
 * - no control characters — a newline splits headers, a tab is stripped by
 *   parsers that then see something different from what was validated
 *
 * Returning null rather than throwing: a bad value is somebody probing or a
 * stale link, and the honest response is to carry on without it.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value === '') return null;
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

/**
 * The sign-in URL, carrying where to come back to.
 *
 * `intent` distinguishes the partner entry from the merchant one; it rides
 * along rather than being a second URL, because the flow is the same and only
 * the account it creates differs.
 */
export function signInUrl(
  returnPath?: string | null,
  intent?: 'store' | 'partner' | null,
): string {
  const params = new URLSearchParams();
  const safe = safeReturnPath(returnPath);
  if (safe) params.set('returnPath', safe);
  if (intent) params.set('intent', intent);

  const query = params.toString();
  return query ? `${SIGN_IN_PATH}?${query}` : SIGN_IN_PATH;
}

/**
 * The store handle a returnPath points into, or null.
 *
 * Used by the picker to skip itself when the person is already on their way
 * somewhere specific. It only READS the handle — whether they may open that
 * store is answered from their own membership list, never from this string.
 */
export function storeHandleOf(returnPath: string | null | undefined): string | null {
  const safe = safeReturnPath(returnPath);
  if (!safe) return null;

  const match = /^\/store\/([^/?#]+)/.exec(safe);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/**
 * The store somebody asked for and cannot enter, or null.
 *
 * Asking for one store and arriving in another is worse than being refused: the
 * screens look alike, and what is changed there is changed in the wrong store.
 * It does not say whether such a store exists.
 */
export function storeTurnedAway(
  returnPath: string | null,
  stores: readonly { readonly handle: string }[],
): string | null {
  const wanted = storeHandleOf(returnPath);
  if (!wanted || !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(wanted)) return null;
  return stores.some((store) => store.handle === wanted) ? null : wanted;
}

/**
 * The store picker, carrying where somebody was going.
 *
 * A separate helper so the three sign-in steps cannot each invent their own
 * spelling of the parameter — which is how one of them came to drop it.
 */
export function storePickerUrl(returnPath: string | null | undefined): string {
  const safe = safeReturnPath(returnPath);
  return safe ? `/?returnPath=${encodeURIComponent(safe)}` : '/';
}

/** The screens in front of the sign-in, and the one that ends it. */
const IN_FRONT = /^\/+(lookup|login|signup|logout)(\/|$)/i;

/**
 * Where somebody goes once they are signed in.
 *
 * One answer, because three things give it at the same moment: the form that
 * was just accepted, the page behind that form as the browser draws it again,
 * and an old sign-in address opened later. When they differed, the browser went
 * back and forth between them until it was refused for asking too often.
 *
 * Never a sign-in screen, whatever the address asked for: those send a
 * signed-in person here. A store goes through the picker, which knows the
 * memberships and scopes the session on the way in.
 */
export function afterSignInUrl(returnPath: string | null | undefined): string {
  const safe = safeReturnPath(returnPath);
  if (!safe) return '/';

  let path: string;
  try {
    path = decodeURIComponent(new URL(safe, 'http://admin.invalid').pathname);
  } catch {
    return '/';
  }
  if (path === '/' || IN_FRONT.test(path)) return '/';
  return storeHandleOf(safe) ? storePickerUrl(safe) : safe;
}

/** A new sign-in in place of one that is over, saying so. */
export function startAgainUrl(returnPath: string | null | undefined): string {
  const params = new URLSearchParams({ again: '1' });
  const onward = safeReturnPath(returnPath);
  if (onward && onward !== '/') params.set('returnPath', onward);
  return `${SIGN_IN_PATH}?${params.toString()}`;
}
