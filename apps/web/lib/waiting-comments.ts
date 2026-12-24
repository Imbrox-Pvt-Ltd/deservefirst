/**
 * Web · lib/waiting-comments.ts
 * How many comments wait for a decision, for the alerts.
 * Layer: web/lib (server).
 */

import { apiFetch, withSearch, withTotal } from './api';
import { moduleAccess } from './module-access';

/** None for somebody who cannot decide on them, and none when it cannot be asked. */
export async function waitingComments(permissions: readonly string[]): Promise<number> {
  if (!permissions.includes('content.publish') || !permissions.includes('content.read')) return 0;
  const access = await moduleAccess();
  if (!access.some((entry) => entry.id === 'content' && entry.available)) return 0;
  try {
    const { meta } = await apiFetch<unknown[]>(
      withSearch('/content/comments', withTotal(new URLSearchParams({ query: 'status:pending', limit: '1' }))),
    );
    return meta.pagination?.totalCount ?? 0;
  } catch {
    return 0;
  }
}
