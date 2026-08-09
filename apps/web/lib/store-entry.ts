/**
 * Web · lib/store-entry.ts
 * Whether a store page may render, or has to go through the door first.
 *
 * Its own module, and pure, because this is a security decision and a security
 * decision that lives inside a layout is one nobody can test. B17-005 was
 * exactly this rule missing: the store switcher rewrote the URL, the session
 * stayed scoped to the previous store, and the admin painted one store's name
 * over another store's data. Every permission check passed — the merchant was a
 * member of both — so the only thing wrong was the label, which is the thing
 * they act on.
 *
 * Two cases send somebody through `/enter/{handle}`, and only that route can
 * settle either, because reissuing an httpOnly cookie needs a route handler:
 *
 *   The session is scoped to a DIFFERENT store. Render and the chrome lies.
 *
 *   The session is scoped to NO store. Render and every screen underneath asks
 *   the API with an unscoped session and reports itself broken — which is the
 *   bug `/enter` was built for in the first place.
 * Layer: web.
 */

export type StoreEntryDecision =
  | { readonly kind: 'render' }
  | { readonly kind: 'enter'; readonly url: string };

export function storeEntryDecision(input: {
  /** The store the session is currently scoped to, if any. */
  readonly sessionStoreId: string | null;
  /** The store the URL names, already resolved from the session's own list. */
  readonly storeId: string;
  readonly handle: string;
  /** The full path being opened, query included, when it is knowable. */
  readonly path?: string | null;
}): StoreEntryDecision {
  if (input.sessionStoreId === input.storeId) return { kind: 'render' };

  /**
   * The return path is carried so the merchant lands where they were going
   * rather than on a store home they did not ask for — but only when it belongs
   * to THIS store. A path naming another store would walk them straight back
   * into the mismatch they are being sent here to resolve.
   */
  const wanted = input.path && input.path.startsWith(`/store/${input.handle}`) ? input.path : null;

  return {
    kind: 'enter',
    url: wanted
      ? `/enter/${input.handle}?returnPath=${encodeURIComponent(wanted)}`
      : `/enter/${input.handle}`,
  };
}
