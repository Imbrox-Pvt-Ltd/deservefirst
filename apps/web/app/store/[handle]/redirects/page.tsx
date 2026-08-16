/**
 * Web · app/store/[handle]/redirects/page.tsx
 * The redirect table, at the path the storefront manifest has contracted since
 * the module was written.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import {
  RedirectList,
  type RedirectDto,
  type StaleRedirectDto,
} from '../../../../components/RedirectList';
import { apiFetch } from '../../../../lib/api';

export default async function RedirectsPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;

  try {
    /**
     * The generic resource surface, not an endpoint of its own.
     *
     * A redirect row IS its two columns, so a hand-written list would only
     * restate the resource declaration — and would be a second answer to the
     * same question the moment one of them changed.
     */
    const response = await apiFetch<RedirectDto[]>(
      // Newest first: the rule a merchant is looking for is almost always the
      // one that appeared because of what they just did.
      '/storefront/url-redirects?order=createdAt%20desc',
    );

    /**
     * Which of those rules no longer lead anywhere (**B41-003**).
     *
     * A second request rather than a field on the list, because this one runs a
     * lookup per rule and the list is served from the resource declaration.
     * A failure here leaves the screen working without the report — the
     * redirects themselves are the reason to be on this page, and losing them
     * because a check failed would be the wrong trade.
     */
    const stale = await apiFetch<StaleRedirectDto[]>('/storefront/url-redirects/stale').catch(
      () => null,
    );

    return (
      <RedirectList handle={handle} redirects={response.data} stale={stale?.data ?? []} />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.urlRedirects"
        title="error.load"
        resource="error.resource.redirects"
        message={error instanceof Error ? error.message : 'error.unknown'}
        hint="error.hint.temporary"
      />
    );
  }
}
