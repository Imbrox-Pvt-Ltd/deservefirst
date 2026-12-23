/**
 * Storefront · domain/page-cache.ts
 * What may be cached, under what key, and how a nonce survives it.
 *
 * Rendering the reference theme's homepage is 86 KB of Liquid across 18
 * sections and several dozen queries. Doing that per visitor is the difference
 * between a storefront and a demonstration.
 *
 * Three questions decide everything here, and the third is the one that turns a
 * cache into a security bug.
 *
 * **What may be cached?** Only an anonymous, successful page. A 404 tells you
 * nothing worth keeping, a 422 holds one person's typing, and a page rendered
 * for somebody signed in is theirs.
 *
 * "Anonymous" had to be made precise before any of this stored anything
 * (**B82-022**). Taken to mean "the render read nothing personal" it excluded
 * every page on the platform, because the reference theme's header prints the
 * cart count everywhere — a 0% hit rate on all fourteen paths, with the whole
 * mechanism below built and never exercised. It means instead that the render
 * read nothing belonging to THIS visitor in particular: a cart that was empty
 * because no cookie named one is the same empty cart the next cookieless
 * visitor would get, and a page built from it is shareable with exactly them.
 * A visitor carrying a cart cookie neither fills the cache nor reads it.
 *
 * **Under what key?** The store, an epoch, the path, and exactly the query
 * parameters the render actually READ. Keying on the whole query lets anyone
 * fill the cache with `?x=1`, `?x=2`; keying on the path alone serves one
 * visitor's `?variant` to the next.
 *
 * **How does a nonce survive?** It does not — a nonce that repeated would not be
 * a nonce. The body is stored with the nonce swapped for a placeholder and a
 * fresh one substituted on every serve.
 *
 * That placeholder is the subtle part, and getting it wrong is worse than not
 * caching at all. A FIXED marker is exploitable: an attacker stores
 * `<script nonce="...marker...">` in a product title, waits for the page to be
 * cached, and the cache itself substitutes a live nonce into their script —
 * defeating the policy using our own machinery. So the placeholder is random per
 * entry, generated when the page is stored, and never sent to a browser. There
 * is nothing for an attacker to have written down in advance.
 * Layer: domain (pure).
 */

export interface CacheDecision {
  readonly cacheable: boolean;
  /** Why not, for a header a developer can read while wondering. */
  readonly reason?: string;
}

export interface CacheConditions {
  readonly method: string;
  readonly status: number;
  /** Null when the render decided this page must not be cached. */
  readonly cacheKey: string | null;
  /** True when a session cookie came with the request. */
  readonly hasSession: boolean;
  /**
   * True when the visitor arrived carrying a draft-request token.
   *
   * The cart cookie, and the hinge of **B82-022**. See `decideCacheable`.
   */
  readonly hasCart: boolean;
  readonly contentType: string;
}

/**
 * Whether this response may be kept.
 *
 * Every clause is a way a cache turns into a leak or a wrong page, so each one
 * says which.
 */
export function decideCacheable(conditions: CacheConditions): CacheDecision {
  if (conditions.method !== 'GET') {
    return { cacheable: false, reason: 'not a GET' };
  }
  if (conditions.status !== 200) {
    // A 404 tells you nothing worth keeping and a 422 holds somebody's typing.
    return { cacheable: false, reason: `status ${conditions.status}` };
  }
  if (conditions.hasCart) {
    /**
     * The visitor brought a basket, so this page is theirs (**B82-022**).
     *
     * This clause and the matching one on the LOOKUP side are what let anything
     * be cached at all. The deadlock was real and both halves of it were right:
     * the header prints `data-cart-count="{{ cart.item_count }}"` on every page,
     * so every render touches the cart, so `personal.touched()` withheld the key
     * on all fourteen paths and the cache stored nothing, ever.
     *
     * What breaks it is noticing WHICH cart was in the page. A visitor with no
     * draft-request cookie has an empty cart by construction — `draftRequest`
     * answers `{ items: [] }` for an absent token — so the badge reads zero, and
     * zero is not somebody else's number. It is the correct number for every
     * visitor who arrives without a cookie, which is most of a storefront's
     * traffic and all of a crawler's.
     *
     * A visitor WITH a cookie is never stored and never served: their count is
     * their own, and the page is rendered for them. So the only cart that ever
     * reaches the cache is the empty one, and the only visitors it reaches are
     * the ones whose cart is empty. Nobody receives anybody else's basket,
     * which is the property this platform cannot trade for throughput.
     */
    return { cacheable: false, reason: 'the visitor is carrying a cart' };
  }
  if (conditions.cacheKey === null) {
    /**
     * Checked AFTER the cart, because a carted visitor's render also withholds
     * the key and the generic reason would then be the only one printed.
     * "The render refused caching" sent a developer looking at `renderPage` for
     * a fault that was in the request — which is how B82-022 stayed a mystery
     * on fourteen paths.
     */
    return { cacheable: false, reason: 'the render refused caching' };
  }
  if (conditions.hasSession) {
    /**
     * The one that matters most.
     *
     * A page rendered for somebody signed in may hold their name, their orders
     * or their cart, and caching it hands that to the next visitor on the same
     * URL. There is no session on a Phase-1 storefront yet, which is exactly why
     * this belongs here now rather than after there is one.
     */
    return { cacheable: false, reason: 'rendered for a signed-in visitor' };
  }
  if (!conditions.contentType.startsWith('text/html')) {
    return { cacheable: false, reason: 'not HTML' };
  }
  return { cacheable: true };
}

/**
 * The full key, including the store and an epoch.
 *
 * The epoch is what makes invalidation possible without tracking which page
 * mentions which product. Bumping it for a store retires everything that store
 * has cached, which is coarse and correct — and correctness is the one property
 * a cache cannot trade away, because a stale price is worse than a slow page.
 *
 * A STRING epoch is allowed, and that is not a convenience. Publishing a theme
 * raises the numeric epoch through an event, but editing a theme file on disk
 * publishes nothing and announces nothing — it only worked before because
 * nothing on this platform was ever cached. So the handler composes the numeric
 * epoch with the theme source's own `reuseKey`, and a developer's saved file
 * retires that store's pages for the same reason a publish does.
 */
export function fullCacheKey(
  storeId: string,
  epoch: number | string,
  pageKey: string,
): string {
  return `page:${storeId}:${epoch}:${pageKey}`;
}

/**
 * Where the read-parameter list for a path is remembered.
 *
 * A lookup has to compute the key BEFORE rendering, but which parameters a page
 * reads is only known AFTER — so the first render of a path teaches the cache
 * what that path varies on, exactly as HTTP's own `Vary` works. Kept under the
 * same epoch as the pages, so a publish retires the lesson along with them: a
 * template that starts reading a new parameter gets a fresh epoch anyway.
 */
export function varyKey(storeId: string, epoch: number | string, path: string): string {
  return `vary:${storeId}:${epoch}:${path}`;
}

/**
 * Swaps a nonce out of a body, for storage.
 *
 * Replaces the exact value rather than matching `nonce="[^"]*"`, which would
 * also rewrite a nonce a theme hard-coded for something else — a cache that
 * quietly edits a theme's markup is a bug that costs somebody a day.
 */
export function substitute(body: string, from: string, to: string): string {
  if (from === '' || !body.includes(from)) return body;
  return body.split(from).join(to);
}

/**
 * How long a page stays cached.
 *
 * Short on purpose. A merchant who changes a price and waits five minutes to
 * see it assumes the platform is broken and changes it again. The epoch is what
 * makes an edit visible at once; this is only the ceiling for whatever the
 * epoch does not catch.
 */
export const DEFAULT_TTL_SECONDS = 60;
