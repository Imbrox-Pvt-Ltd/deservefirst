/**
 * Web · lib/legacy-paths.ts
 * Where a moved admin URL now lives.
 *
 * The mapping itself is in `packages/contracts` — the same table the fitness
 * rule reads — so a path can move in exactly one place. This only knows how to
 * apply it to a request.
 *
 * Every rewrite is SUFFIX-PRESERVING. `/store/x/blogs/123` has to reach
 * `/store/x/content/articles/123`, not the list: a bookmark to one post is the
 * bookmark most worth keeping, and a redirect that drops the tail is a
 * redirect that loses the thing somebody saved.
 * Layer: web.
 */

import { legacyStorePaths } from '@deservefirst/contracts';

/**
 * The canonical URL for a moved path, or null when nothing moved.
 *
 * Matches on the segment after `/store/{handle}/`, so it cannot fire on a
 * store whose handle happens to be `blogs`, and cannot rewrite a path that
 * merely contains the word further along.
 */
export function canonicalFor(pathname: string): string | null {
  const match = /^\/store\/([^/]+)\/([^/?#]+)(\/.*)?$/.exec(pathname);
  if (!match) return null;

  const [, handle, segment, rest = ''] = match;
  const moved = legacyStorePaths.find((entry) => entry.from === segment);
  if (!moved) return null;

  return `/store/${handle}/${moved.to}${rest}`;
}
