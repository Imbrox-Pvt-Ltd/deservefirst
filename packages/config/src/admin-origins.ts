/**
 * Config · admin-origins.ts
 * Which web pages may change something on behalf of whoever is signed in.
 *
 * A store's theme is somebody else's JavaScript. When stores and the admin are
 * under one parent domain a browser calls them the same SITE, and sends the
 * session cookie with a form a store page posts here: `SameSite` compares sites
 * and not origins. So the origin itself is checked, against this list.
 *
 * The list comes from settings, never from the request: `Host` and
 * `x-forwarded-host` are written by whoever is calling.
 * Layer: config (no framework, no I/O).
 */

import { branding } from './branding';

type Env = Readonly<Record<string, string | undefined>>;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function originOf(address: string | undefined): string | null {
  const value = address?.trim();
  return value && URL.canParse(value) ? new URL(value).origin : null;
}

export function adminOrigins(env: Env): ReadonlySet<string> {
  const { admin, accounts, partners, developers } = branding.domains;
  const addresses = [
    env.WEB_PUBLIC_URL,
    env.DF_ADMIN_ORIGIN,
    ...[admin, accounts, partners, developers].map((host) => `https://${host}`),
  ];
  return new Set(addresses.map(originOf).filter((origin): origin is string => origin !== null));
}

export interface WriteRequest {
  readonly method: string;
  /** `Origin`. A page can hide it, as the word `null`, and cannot change it. */
  readonly origin: string | null | undefined;
  /** `Sec-Fetch-Site`. The browser's own word, sent over HTTPS and to localhost. */
  readonly fetchSite: string | null | undefined;
}

/**
 * Whether a page of ours sent this, or no page at all.
 *
 * Browsers put an `Origin` on every write, so a request without one is a
 * server or a tool. It holds no visitor's cookies, and the usual checks apply.
 */
export function isOwnWrite(request: WriteRequest, origins: ReadonlySet<string>): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
  if (request.origin) return origins.has(request.origin);
  return !request.fetchSite || request.fetchSite === 'same-origin';
}
