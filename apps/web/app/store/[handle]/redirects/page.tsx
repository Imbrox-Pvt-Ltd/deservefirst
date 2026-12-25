/**
 * Web · app/store/[handle]/redirects/page.tsx
 * The redirect table, at the path the storefront manifest has contracted since
 * the module was written.
 * Layer: web.
 */

import { parseListQuery } from '@deservefirst/contracts';

import { ErrorState } from '../../../../components/ErrorState';
import {
  RedirectList,
  type RedirectDto,
  type StaleRedirectDto,
} from '../../../../components/RedirectList';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch, withTotal } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { addedSince, addedWithinFrom } from '../../../../lib/redirects';
import { ownViews, viewActions } from '../../../../lib/saved-views';
import { listQueryFrom } from '../../../../lib/stores';

export default adminScreen('/store/:handle/redirects', keepOpen(async function RedirectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const views = await ownViews('redirects');
  const query = listQueryFrom(await searchParams, views);
  const viewId = query.get('savedViewId') ?? '';
  query.delete('savedViewId');
  const search = query.get('query') ?? '';
  const added = addedWithinFrom(query.get('added'));
  query.delete('added');
  if (added) query.set('query', `${search} createdAt:>=${addedSince(added, new Date())}`.trim());
  const { sort, columns } = parseListQuery(query);
  // Newest first: the rule a merchant is looking for is almost always the one
  // that appeared because of what they just did.
  if (!query.has('order')) query.set('order', 'createdAt desc');

  try {
    /**
     * The generic resource surface, not an endpoint of its own.
     *
     * A redirect row IS its two columns, so a hand-written list would only
     * restate the resource declaration — and would be a second answer to the
     * same question the moment one of them changed.
     */
    const response = await apiFetch<RedirectDto[]>(
      withSearch('/storefront/url-redirects', withTotal(query)),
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
      <RedirectList
        handle={handle}
        redirects={response.data}
        stale={stale?.data ?? []}
        query={search}
        added={added}
        views={views}
        viewId={viewId}
        viewActions={viewActions('redirects')}
        sort={sort}
        columns={columns}
        pageInfo={response.meta.pagination ?? undefined}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.urlRedirects"
        title="error.load"
        resource="error.resource.redirects"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
