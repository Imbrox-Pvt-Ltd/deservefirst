/**
 * Core · http/asked-address.ts
 * What a request asks for, read in one place.
 *
 * One route can be asked for in many spellings: with any letter percent-encoded,
 * or as a whole `http://…` address. The router understands all of them, so a
 * rule that read the text itself could be walked around. Rules ask which route
 * was matched; only this file reads the text, and a fitness rule keeps it so.
 * Layer: core.
 */

/** The part of a transport's request that this needs. */
interface Asked {
  readonly url: string;
  readonly headers: { readonly host?: string | undefined };
  readonly routeOptions?: { readonly url?: string | undefined };
}

/** The route as it was registered, such as `/v/pages/:id`. Null when there is none. */
export const matchedRoute = (request: Asked): string | null => request.routeOptions?.url ?? null;

/**
 * The address as text: for storefronts, which have no routes, and for logs.
 * Two slashes would be read as a host, and nothing after them as no address at all.
 */
export const askedAddress = (request: Asked): URL =>
  new URL(request.url.startsWith('//') ? `http://internal${request.url}` : request.url, 'http://internal');

/** Split by hand: this runs before anything has checked that the address can be read. */
export function askedText(request: Asked): { readonly path: string; readonly query: URLSearchParams } {
  const [path = '', ...query] = request.url.split('?');
  return { path, query: new URLSearchParams(query.join('?')) };
}

/**
 * Whether a whole address names another host than the `Host` header does.
 *
 * Everything here believes the header. A proxy in front may have believed the
 * address, and passed on a request it would have refused.
 */
export function namesAnotherHost(request: Asked): boolean {
  if (request.url.startsWith('/') || request.url === '*') return false;
  try {
    const asked = new URL(request.url);
    return !/^https?:$/.test(asked.protocol) || asked.host !== new URL(`${asked.protocol}//${request.headers.host ?? ''}`).host;
  } catch {
    return true;
  }
}
