/**
 * Storefront · api/kept-names.ts
 * The names of the parameters that a path's kept pages differ by.
 *
 * Learned from the pages as they are drawn, and needed before one can be found.
 * Used for the pages kept for speed and for the last good ones alike.
 * Layer: api.
 */

import { cacheKeyFor, MAX_VARY_KEYS } from '../domain';
import type { PageCache } from './storefront-ports';

/** Where the page for this address is kept, or null when none of its path is. */
export async function whereKept(cache: PageCache, list: string, path: string, query: string): Promise<string | null> {
  const known = await cache.get(list);
  return known && placeOf(path, query, namesIn(known.body));
}

/**
 * Adds what this page asked for to its path's names, and says where to keep it.
 *
 * What any page of the path asked for, not only this one: a page may ask for `b`
 * only when it was given `a`, and forgetting that `b` matters served `?a=1` to
 * whoever sent `?a=1&b=2`. Null when there are too many: a theme that makes its
 * names from the address would add one a request.
 */
export async function placeToKeep(
  cache: PageCache,
  list: string,
  page: { readonly path: string; readonly query: string; readonly asked: readonly string[]; readonly expiresAt: number },
): Promise<string | null> {
  const known = await cache.get(list);
  const names = [...new Set([...(known ? namesIn(known.body) : []), ...page.asked])].sort();
  if (names.length > MAX_VARY_KEYS) return null;
  await cache.set(list, {
    status: 200,
    headers: {},
    body: JSON.stringify(names),
    noncePlaceholder: null,
    // Never before a page that was kept by it.
    expiresAt: Math.max(page.expiresAt, known?.expiresAt ?? 0),
  });
  return placeOf(page.path, page.query, names);
}

/**
 * The page's key, and the names it was made for.
 *
 * The key leaves out a name that was not given. Were the names lost while a page
 * stays, `?a=1` would be found by whoever sent `?a=1&b=2`. Under its names it is
 * not. They are read before the page on every hit, and so evicted before it.
 */
function placeOf(path: string, query: string, names: readonly string[]): string {
  const key = cacheKeyFor(path, query, names);
  return names.length === 0 ? key : `${key} ${names.join(',')}`;
}

function namesIn(body: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === 'string') : [];
  } catch {
    return [];
  }
}
