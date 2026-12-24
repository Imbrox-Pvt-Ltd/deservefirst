/**
 * Web · lib/store-lookup.ts
 * Asks every list a person may read for its first matches.
 *
 * One answer for the search page and for the search that opens over a screen,
 * so the two cannot find different things.
 * Layer: web/lib (server).
 */

import { availableModuleIds } from '@deservefirst/contracts';

import { apiFetch, withSearch } from './api';
import { moduleAccess } from './module-access';
import { searchKindsFor, type SearchKind } from './store-search';

export interface SearchGroup {
  readonly id: string;
  readonly labelKey: string;
  readonly failed: boolean;
  readonly hits: readonly { readonly id: string; readonly title: string; readonly url: string }[];
  /** The full list with the same words, when there is more to see. */
  readonly moreUrl: string | null;
}

export async function kindsFor(permissions: readonly string[]): Promise<readonly SearchKind[]> {
  return searchKindsFor(availableModuleIds(await moduleAccess()), permissions);
}

export function lookUpIn(
  kinds: readonly SearchKind[], handle: string, term: string, perKind: number,
): Promise<readonly SearchGroup[]> {
  return Promise.all(
    kinds.map(async (kind): Promise<SearchGroup> => {
      const base = { id: kind.id, labelKey: kind.labelKey };
      try {
        const { data, meta } = await apiFetch<({ id: string } & Record<string, unknown>)[]>(
          withSearch(kind.endpoint, new URLSearchParams({ query: term, limit: String(perKind) })),
        );
        return {
          ...base,
          failed: false,
          hits: data.map((row) => ({ id: row.id, title: kind.title(row), url: kind.open(handle, row.id) })),
          moreUrl: meta.pagination?.hasNextPage
            ? `${kind.list(handle)}?${new URLSearchParams({ query: term }).toString()}`
            : null,
        };
      } catch {
        // One list that cannot answer must not hide the others.
        return { ...base, failed: true, hits: [], moreUrl: null };
      }
    }),
  );
}
