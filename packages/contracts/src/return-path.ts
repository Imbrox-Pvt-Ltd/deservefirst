/**
 * Contracts · return-path.ts
 * The one rule for "where was this person going", shared by the API, which
 * stores the answer, and the admin, which follows it.
 *
 * They were two rules, and the API's let through what the admin's refused.
 * Whichever of them is asked, an address that a browser could read as another
 * site gets the same answer now.
 * Layer: contracts (pure function; no I/O).
 */

const HERE = 'http://here.invalid';

/** A browser given this address stays on the site it is on. */
function staysHere(path: string): boolean {
  if (!path.startsWith('/')) return false;
  // Browsers drop tabs and line breaks before they read an address, and a line
  // break splits a header: what was checked is then not what is followed.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  try {
    // Read the way a browser reads it: `//host` and `/\host` are other sites.
    // `/..//host` stays here, and becomes `//host` once it is shortened.
    const url = new URL(path, HERE);
    return url.origin === HERE && !url.pathname.startsWith('//');
  } catch {
    return false;
  }
}

/**
 * A path on this site that is safe to go to, or null.
 *
 * It may arrive percent-encoded as a whole. One that is already a path is
 * returned as it came, so that `?q=a%26b` keeps its meaning, but it has to be
 * safe read either way. Null and no error: a stale link or somebody probing,
 * and both are sent to the front page.
 */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value === '') return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return null;
  }
  const path = value.startsWith('/') ? value : decoded;
  return staysHere(path) && staysHere(decoded) ? path : null;
}
