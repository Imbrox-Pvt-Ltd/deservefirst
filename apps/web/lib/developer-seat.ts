/**
 * Web · lib/developer-seat.ts
 * What somebody's seat in an organization lets them do, and one of its apps.
 *
 * Only for what a screen offers: the API asks for the same right again.
 * Layer: web/lib (server).
 */

import { apiFetch } from './api';
import type { AppDetailDto, PartnerSummaryDto } from './types';

export async function seatMay(orgId: string, permission: string): Promise<boolean> {
  const { data } = await apiFetch<PartnerSummaryDto[]>('/partners');
  return data.find(({ id }) => id === orgId)?.permissions?.includes(permission) ?? false;
}

export async function developerApp(orgId: string, appId: string): Promise<{ app: AppDetailDto; canManage: boolean }> {
  const [{ data }, canManage] = await Promise.all([
    apiFetch<AppDetailDto>(`/partners/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}`),
    seatMay(orgId, 'partner.apps.manage'),
  ]);
  return { app: data, canManage };
}
