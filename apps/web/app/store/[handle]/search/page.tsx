/**
 * Web · app/store/[handle]/search/page.tsx
 * What the top bar found, grouped by kind.
 * Layer: web.
 */

import { availableModuleIds } from '@deservefirst/contracts';

import { StoreSearchResults, type SearchGroup } from '../../../../components/StoreSearchResults';
import { apiFetch, withSearch } from '../../../../lib/api';
import { moduleAccess } from '../../../../lib/module-access';
import { searchKindsFor } from '../../../../lib/store-search';
import { currentSession } from '../../../../lib/stores';

/** Enough to recognise the one meant; the list itself has the rest. */
const PER_KIND = '5';

export default async function StoreSearch({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ handle }, search, session, access] = await Promise.all([
    params,
    searchParams,
    currentSession(),
    moduleAccess(),
  ]);
  const term = (typeof search.query === 'string' ? search.query : '').trim();
  const kinds = searchKindsFor(availableModuleIds(access), session?.permissions ?? []);

  const groups: readonly SearchGroup[] = term
    ? await Promise.all(
        kinds.map(async (kind): Promise<SearchGroup> => {
          const base = { id: kind.id, labelKey: kind.labelKey };
          try {
            const { data, meta } = await apiFetch<({ id: string } & Record<string, unknown>)[]>(
              withSearch(kind.endpoint, new URLSearchParams({ query: term, limit: PER_KIND })),
            );
            return {
              ...base,
              failed: false,
              hits: data.map((row) => ({
                id: row.id,
                title: kind.title(row),
                url: kind.open(handle, row.id),
              })),
              moreUrl: meta.pagination?.hasNextPage
                ? `${kind.list(handle)}?${new URLSearchParams({ query: term }).toString()}`
                : null,
            };
          } catch {
            // One list that cannot answer must not hide the others.
            return { ...base, failed: true, hits: [], moreUrl: null };
          }
        }),
      )
    : [];

  return <StoreSearchResults term={term} groups={groups} />;
}
