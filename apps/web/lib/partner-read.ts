/**
 * Web · lib/partner-read.ts
 * Asking for a partner's records, with the page somebody turned to.
 * Layer: web/lib (server).
 */

import { LIST_QUERY_PARAMS } from '@deservefirst/contracts';

import { apiFetch, withSearch } from './api';
import type { PartnerAppAboutDto, RecordPage } from './partner-records';

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const underPartner = (partnerId: string, path: string): string =>
  `/partners/${encodeURIComponent(partnerId)}${path}`;

/** One page of a list that has no search: only where it was turned to is passed on. */
export async function recordPage<T>(partnerId: string, path: string, search: SearchParams, limit = 25): Promise<RecordPage<T>> {
  const asked = await search;
  const query = new URLSearchParams({ [LIST_QUERY_PARAMS.limit]: String(limit) });
  for (const name of [LIST_QUERY_PARAMS.cursor, LIST_QUERY_PARAMS.before]) {
    const value = asked[name];
    if (typeof value === 'string') query.set(name, value);
  }
  return (await apiFetch<RecordPage<T>>(withSearch(underPartner(partnerId, path), query))).data;
}

export const aboutApp = async (partnerId: string, appId: string): Promise<PartnerAppAboutDto> =>
  (await apiFetch<PartnerAppAboutDto>(underPartner(partnerId, `/apps/${encodeURIComponent(appId)}/about`))).data;

/** What this seat may do; empty when it cannot be read, so nothing is offered that would be refused. */
export async function seatPermissions(partnerId: string): Promise<readonly string[]> {
  return apiFetch<{ id: string; permissions?: readonly string[] }[]>('/partners').then(
    ({ data }) => data.find(({ id }) => id === partnerId)?.permissions ?? [],
    () => [],
  );
}
