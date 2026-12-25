/**
 * Web · app/partners/[partnerId]/search/page.tsx
 * What the partner top bar opens (gap B10-004).
 * Layer: web.
 */

import {
  PartnerSearchResults,
  type PartnerSearchHitDto,
} from '../../../../components/PartnerSearchResults';
import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';

interface SearchResponse {
  readonly term: string;
  readonly tooShort: boolean;
  readonly hits: readonly PartnerSearchHitDto[];
}

export default adminScreen('/partners/:partnerId/search', async function PartnerSearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { partnerId } = await params;
  const raw = (await searchParams).q;
  const term = typeof raw === 'string' ? raw : '';

  try {
    const response = await apiFetch<SearchResponse>(
      `/partners/${partnerId}/search?q=${encodeURIComponent(term)}`,
    );

    return (
      <PartnerSearchResults
        term={response.data.term}
        tooShort={response.data.tooShort}
        hits={response.data.hits}
        minLength={2}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.search"
        title="error.searchFailed"
        {...refusal(error)}
      />
    );
  }
});
