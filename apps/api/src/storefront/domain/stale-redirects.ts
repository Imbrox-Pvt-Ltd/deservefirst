/**
 * Storefront · domain/stale-redirects.ts
 * Deciding what a redirect's target would have to BE for the rule to work.
 *
 * **B41-003 / B40-006.** The gap was first written as "validate redirect
 * targets when they are created", and Batch 41 measured that and found it
 * structurally incapable of catching the case that prompted it: redirects are
 * created by `redirectForHandleChange` on a rename, so the target is the new
 * handle and resolves by construction. The demo's
 * `/products/paper-notebook → /products/paper-notebook-a5` broke LATER, when
 * the target was drafted. Staleness, not invalid input.
 *
 * Batch 41 then declined to build a detector because there was said to be no
 * merchant surface to report on. That was wrong, and worth saying plainly:
 * `/store/{handle}/redirects` has existed since the module was written, listing
 * every rule. The check belongs on those rows, and this file is the half of it
 * that needs no database.
 *
 * What is here is only the QUESTION. Answering it means reading the store, so
 * it lives in the application layer — but which lookup to run is a fact about
 * the URL grammar, and that is domain.
 * Layer: domain (pure).
 */

import { matchRoute } from './routing';

/**
 * What a target path points at, and therefore what would have to exist.
 *
 * `unverifiable` is the interesting member. A redirect to `/search?q=linen`, to
 * `/cart`, or to the home page is a rule the platform cannot confirm by looking
 * something up — those paths always answer. Reporting them as broken would
 * teach a merchant to ignore the whole column, which is worse than not checking
 * them, so they are excluded and named rather than guessed at.
 */
export type RedirectTarget =
  | { readonly kind: 'product'; readonly handle: string }
  | { readonly kind: 'collection'; readonly handle: string }
  | { readonly kind: 'page'; readonly handle: string }
  | { readonly kind: 'blog'; readonly handle: string }
  | { readonly kind: 'article'; readonly blogHandle: string; readonly handle: string }
  | { readonly kind: 'unverifiable'; readonly why: string };

export function redirectTargetOf(to: string): RedirectTarget {
  /**
   * A target on another host is somebody else's to keep working.
   *
   * `assertRedirectValid` already refuses these at creation, so one in the
   * table predates that check or arrived another way. Either way this cannot
   * verify it, and saying so is more useful than calling it broken.
   */
  if (/^[a-z][a-z0-9+.-]*:/i.test(to) || to.startsWith('//')) {
    return { kind: 'unverifiable', why: 'The target is on another site.' };
  }

  // The query is not part of what a path resolves to; `?variant=` on a product
  // link is normal and says nothing about whether the product exists.
  const path = to.split('?')[0] ?? to;
  const match = matchRoute(path);

  switch (match.pageType) {
    case 'product':
      return match.handle
        ? { kind: 'product', handle: match.handle }
        : { kind: 'unverifiable', why: 'The target has no product handle.' };
    case 'collection':
      return match.handle
        ? { kind: 'collection', handle: match.handle }
        : { kind: 'unverifiable', why: 'The target has no collection handle.' };
    case 'page':
      /**
       * A policy renders as a page and lives under `/policies/`, where the
       * page's own handle lookup would not find it. Left unverifiable rather
       * than answered wrongly.
       */
      return match.parentHandle === 'policies'
        ? { kind: 'unverifiable', why: 'Policy pages are always published.' }
        : match.handle
          ? { kind: 'page', handle: match.handle }
          : { kind: 'unverifiable', why: 'The target has no page handle.' };
    case 'blog':
      return match.handle
        ? { kind: 'blog', handle: match.handle }
        : { kind: 'unverifiable', why: 'The target has no blog handle.' };
    case 'article':
      return match.handle && match.parentHandle
        ? { kind: 'article', blogHandle: match.parentHandle, handle: match.handle }
        : { kind: 'unverifiable', why: 'The target has no article handle.' };
    default:
      /**
       * Index, search, cart, account, and anything the router calls 404.
       *
       * A 404 pageType here does NOT mean the target is broken — it means the
       * path is not one of the five shapes that name a record, e.g. `/tools`
       * served by a theme template. Treating "I do not recognise it" as "it is
       * broken" is the failure mode that would make this column noise.
       */
      return { kind: 'unverifiable', why: 'This kind of path is not checked.' };
  }
}

/** What a merchant is told when the target names a record that is not there. */
export function missingTargetReason(target: RedirectTarget): string {
  switch (target.kind) {
    case 'product':
      return 'No published product with this handle.';
    case 'collection':
      return 'No published collection with this handle.';
    case 'page':
      return 'No published page with this handle.';
    case 'blog':
      return 'No blog with this handle.';
    case 'article':
      return 'No published post with this handle in that blog.';
    case 'unverifiable':
      return target.why;
  }
}
