/**
 * Web · app/dashboard/[orgId]/stores/[storeId]/login/route.ts
 * From an organization's list of stores into one of them.
 *
 * The way in that `/enter/{handle}` is, for somebody who comes from the
 * organization and knows the store by its id. It scopes the session, which only
 * a route handler or an action can do.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { developerPaths, storePaths } from '@deservefirst/contracts';

import { apiFetch } from '../../../../../../lib/api';
import { signInUrl } from '../../../../../../lib/auth-entry';
import { readSession } from '../../../../../../lib/stores';
import type { PartnerStoreDto } from '../../../../../../lib/types';
import { isNoAnswer } from '../../../../../../lib/unreachable';
import { chooseStore } from '../../../../../actions/auth';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgId: string; storeId: string }> },
) {
  // Looking at a list of stores must not open one.
  if (request.headers.has('next-router-prefetch')) return new Response(null, { status: 204 });

  const { orgId, storeId } = await params;
  const read = await readSession();
  if (read.kind === 'signedOut') redirect(signInUrl(developerPaths.storeLogin(orgId, storeId)));
  // The list of stores says that nobody answered, and offers to try again.
  if (read.kind === 'failed') redirect(developerPaths.stores(orgId));

  // Both lists are the person's own, so an id somebody guessed opens nothing.
  const store = read.session.stores.find(({ id }) => id === storeId);
  let listed = false;
  if (store) {
    try {
      const { data } = await apiFetch<readonly PartnerStoreDto[]>(`/partners/${encodeURIComponent(orgId)}/stores`);
      listed = data.some((entry) => entry.storeId === storeId);
    } catch (error) {
      if (isNoAnswer(error)) redirect(developerPaths.stores(orgId));
    }
  }
  // The store's page says how far they have got, or that there is no such store.
  if (!store || !listed) redirect(developerPaths.store(orgId, encodeURIComponent(storeId)));

  const opened = await chooseStore(store.id);
  if (!opened.ok && opened.retry) redirect(`/enter/${store.handle}/busy`);
  if (!opened.ok) throw new Error(opened.error);
  redirect(storePaths.root(store.handle));
}
