/**
 * Web · app/store/[handle]/search/page.tsx
 * What the top bar found, grouped by kind.
 * Layer: web.
 */

import { SessionUnreadable } from '../../../../components/SessionUnreadable';
import { StoreSearchResults } from '../../../../components/StoreSearchResults';
import { adminScreen } from '../../../../lib/admin-screen';
import { kindsFor, lookUpIn } from '../../../../lib/store-lookup';
import { readSession } from '../../../../lib/stores';

/** Enough to recognise the one meant; the list itself has the rest. */
const PER_KIND = 5;

export default adminScreen('/store/:handle/search', async function StoreSearch({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ handle }, search, read] = await Promise.all([
    params,
    searchParams,
    readSession(),
  ]);
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  const session = read.kind === 'session' ? read.session : null;
  const term = (typeof search.query === 'string' ? search.query : '').trim();
  const groups = term ? await lookUpIn(await kindsFor(session?.permissions ?? []), handle, term, PER_KIND) : [];

  return <StoreSearchResults term={term} groups={groups} />;
});
