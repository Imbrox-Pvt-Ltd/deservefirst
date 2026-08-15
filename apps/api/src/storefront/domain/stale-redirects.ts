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
  /**
   * Not checkable, and WHY as a catalogue key rather than a sentence.
   *
   * `why: string` held eight English sentences inside a domain type — copy in
   * a data structure, which is the shape Batch 74 caught in the design system
   * and the same one that hid **B74-002** here: a French merchant read the
   * whole stale column in English because nothing above this could look these
   * up. Same move as `Banner`'s `wordKey` (§4.9.4).
   */
  | { readonly kind: 'unverifiable'; readonly whyKey: StaleReason };

/**
 * Every sentence this report can say to a merchant, as keys.
 *
 * A closed vocabulary, so a screen that renders one of these renders a
 * translated one, and adding a ninth means adding it to both catalogues or
 * failing CI (**R25** / §4.9.4).
 */
export type StaleReason =
  | 'redirect.stale.productMissing'
  | 'redirect.stale.collectionMissing'
  | 'redirect.stale.pageMissing'
  | 'redirect.stale.blogMissing'
  | 'redirect.stale.articleMissing'
  | 'redirect.stale.otherSite'
  | 'redirect.stale.noProductHandle'
  | 'redirect.stale.noCollectionHandle'
  | 'redirect.stale.noPageHandle'
  | 'redirect.stale.noBlogHandle'
  | 'redirect.stale.noArticleHandle'
  | 'redirect.stale.policyAlwaysPublished'
  | 'redirect.stale.pathNotChecked';

export function redirectTargetOf(to: string): RedirectTarget {
  /**
   * A target on another host is somebody else's to keep working.
   *
   * `assertRedirectValid` already refuses these at creation, so one in the
   * table predates that check or arrived another way. Either way this cannot
   * verify it, and saying so is more useful than calling it broken.
   */
  if (/^[a-z][a-z0-9+.-]*:/i.test(to) || to.startsWith('//')) {
    return { kind: 'unverifiable', whyKey: 'redirect.stale.otherSite' };
  }

  // The query is not part of what a path resolves to; `?variant=` on a product
  // link is normal and says nothing about whether the product exists.
  const path = to.split('?')[0] ?? to;
  const match = matchRoute(path);

  switch (match.pageType) {
    case 'product':
      return match.handle
        ? { kind: 'product', handle: match.handle }
        : { kind: 'unverifiable', whyKey: 'redirect.stale.noProductHandle' };
    case 'collection':
      return match.handle
        ? { kind: 'collection', handle: match.handle }
        : { kind: 'unverifiable', whyKey: 'redirect.stale.noCollectionHandle' };
    case 'page':
      /**
       * A policy renders as a page and lives under `/policies/`, where the
       * page's own handle lookup would not find it. Left unverifiable rather
       * than answered wrongly.
       */
      return match.parentHandle === 'policies'
        ? { kind: 'unverifiable', whyKey: 'redirect.stale.policyAlwaysPublished' }
        : match.handle
          ? { kind: 'page', handle: match.handle }
          : { kind: 'unverifiable', whyKey: 'redirect.stale.noPageHandle' };
    case 'blog':
      return match.handle
        ? { kind: 'blog', handle: match.handle }
        : { kind: 'unverifiable', whyKey: 'redirect.stale.noBlogHandle' };
    case 'article':
      return match.handle && match.parentHandle
        ? { kind: 'article', blogHandle: match.parentHandle, handle: match.handle }
        : { kind: 'unverifiable', whyKey: 'redirect.stale.noArticleHandle' };
    default:
      /**
       * Index, search, cart, account, and anything the router calls 404.
       *
       * A 404 pageType here does NOT mean the target is broken — it means the
       * path is not one of the five shapes that name a record, e.g. `/tools`
       * served by a theme template. Treating "I do not recognise it" as "it is
       * broken" is the failure mode that would make this column noise.
       */
      return { kind: 'unverifiable', whyKey: 'redirect.stale.pathNotChecked' };
  }
}

/**
 * What a merchant is told when the target names a record that is not there —
 * as a KEY, so they are told it in their own language (**B74-002**).
 */
export function missingTargetReason(target: RedirectTarget): StaleReason {
  switch (target.kind) {
    case 'product':
      return 'redirect.stale.productMissing';
    case 'collection':
      return 'redirect.stale.collectionMissing';
    case 'page':
      return 'redirect.stale.pageMissing';
    case 'blog':
      return 'redirect.stale.blogMissing';
    case 'article':
      return 'redirect.stale.articleMissing';
    case 'unverifiable':
      return target.whyKey;
  }
}
