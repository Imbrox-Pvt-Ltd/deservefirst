/**
 * UI · templates/list-count.ts
 * How many there are, as a list may honestly say it.
 *
 * A page of 50 out of 137 announced "50 stores", because the page was all the
 * table could count. With a total from the server that is what is said; without
 * one, a list with more pages says "50+", never the page as if it were all.
 * Layer: ui/templates.
 */

import type { Connection } from '@deservefirst/contracts';

export function listCount(connection: Connection<unknown>): string {
  const { nodes, pageInfo, totalCount } = connection;
  if (totalCount !== undefined) return String(totalCount);
  const more = pageInfo.hasNextPage || pageInfo.hasPreviousPage;
  return more ? `${nodes.length}+` : String(nodes.length);
}
