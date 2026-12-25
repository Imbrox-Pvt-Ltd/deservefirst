/**
 * Web · lib/own-requests.ts
 * Refuses what another website asked this browser to do here.
 *
 * Runs in middleware, before any action. The framework makes a similar check
 * for server actions only, and compares against the `Host` it was sent.
 * Layer: web/lib.
 */

import { adminOrigins, isOwnWrite } from '@deservefirst/config';

/** Addresses that change the session when they are only visited. */
const LOGOUT = '/logout';
const ENTER = /^\/enter\/|^\/dashboard\/[^/]+\/stores\/[^/]+\/login\/?$/;

export type Verdict = 'allowed' | 'refused' | 'home';

export function verdictOn(request: { method: string; pathname: string; headers: Headers }): Verdict {
  const { method, pathname, headers } = request;
  const fetchSite = headers.get('sec-fetch-site');
  const origin = headers.get('origin');

  /**
   * `same-origin` is enough here, whatever address this admin is reached by: it
   * is the browser's own statement, and a page on another host cannot get it.
   */
  if (fetchSite !== 'same-origin' && !isOwnWrite({ method, origin, fetchSite }, adminOrigins(process.env))) {
    console.warn(
      `WARN [admin] Refused a ${method} from ${JSON.stringify(origin?.slice(0, 200) ?? null)}. ` +
        'If that is this admin, set WEB_PUBLIC_URL to it.',
    );
    return 'refused';
  }

  const elsewhere = fetchSite === 'same-site' || fetchSite === 'cross-site';
  if (!elsewhere) return 'allowed';
  if (pathname === LOGOUT) return 'home';
  // A link in an email may open a store. A picture or a script may not.
  if (ENTER.test(pathname) && headers.get('sec-fetch-dest') !== 'document') return 'refused';
  return 'allowed';
}
