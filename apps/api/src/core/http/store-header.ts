/**
 * Core · http/store-header.ts
 * Whether an `X-Store-Id` header may be believed.
 *
 * The header used to CHOOSE the store, until §5.6 moved authority into the
 * session and every `x-*` authority header was deleted — a caller could
 * otherwise name any store and be believed. What was left behind is worse than
 * either arrangement: the header is accepted, ignored, and the request runs
 * against whatever store the session is scoped to. A caller who writes to
 * store B gets a 201 describing a row that landed in store A, and nothing says
 * so.
 *
 * It is NOT a tenant leak — the store used is always one the caller is a member
 * of — which is exactly why it is a trap rather than a breach: everything looks
 * like it worked. The decision lives here rather than in the transport hook so
 * a test can ask it directly.
 * Layer: core/http.
 */

export interface StoreHeaderCheck {
  /** The value of `X-Store-Id`, or null when the caller sent none. */
  readonly claimed: string | null;
  /** The store the SESSION is scoped to, or null for anonymous/platform calls. */
  readonly sessionStoreId: string | null;
  /** Storefront requests are resolved by host and have no admin session. */
  readonly isStorefront?: boolean;
}

export interface StoreHeaderRefusal {
  readonly claimed: string;
  readonly sessionStoreId: string;
  readonly detail: string;
}

/**
 * The refusal a mismatched header earns, or null when the request may proceed.
 *
 * Null in three cases, each deliberate: no header at all (the normal request),
 * a header that agrees with the session (what the admin sends), and a caller
 * with no store scope — sign-in, the operator surface and app tokens each
 * resolve their own scope, and refusing them would break flows that never had
 * this problem.
 */
export function storeHeaderRefusal(input: StoreHeaderCheck): StoreHeaderRefusal | null {
  const claimed = input.claimed?.trim();
  if (!claimed) return null;
  if (input.isStorefront) return null;
  if (input.sessionStoreId === null) return null;
  if (input.sessionStoreId === claimed) return null;

  return {
    claimed,
    sessionStoreId: input.sessionStoreId,
    detail:
      `This session is scoped to "${input.sessionStoreId}", not "${claimed}". ` +
      'Switch with POST /auth/switch-store, then retry. The header cannot choose the ' +
      'store: authority comes from the session.',
  };
}

/** The store, by handle, that the page a person is looking at was opened for. */
export const OPENED_STORE_HEADER = 'x-store-handle';

/**
 * The page is open on one store and the session has moved to another.
 *
 * A session holds one store, and opening a second in another tab moves it for
 * both. Refused rather than sent to the page's store: moving the session back
 * would break the other tab the same way, and deciding the store per request
 * would let a header choose it.
 */
export class OtherStoreError extends Error {
  readonly status = 412;
  readonly code = 'precondition_failed';
  readonly reason = 'error.otherStore';
  readonly params: Readonly<Record<string, string>>;

  constructor(opened: string) {
    super(`This page is open on "${opened}", and the session is now in another store. Nothing was done.`);
    this.name = 'OtherStoreError';
    this.params = { store: opened };
  }
}
