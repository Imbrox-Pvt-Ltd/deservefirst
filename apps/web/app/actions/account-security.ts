'use server';

/**
 * Web · app/actions/account-security.ts
 * The devices somebody is signed in on. They belong to the person and not to
 * a store.
 *
 * Every refusal is the API's reason, for the screen to say in the reader's
 * language.
 * Layer: web/actions.
 */

import { ApiError, apiFetch, refusal } from '../../lib/api';
import type { StaffResult } from './staff';

export type SecurityResult<T = unknown> = StaffResult & { readonly data?: T };

async function post<T>(path: string, body: unknown = {}): Promise<SecurityResult<T>> {
  try {
    const { data } = await apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
    return { ok: true, data };
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
}

export interface DeviceDto {
  readonly id: string;
  /** Null when the browser did not say. */
  readonly browser: string | null;
  readonly system: string | null;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly current: boolean;
}

export async function listDevices(): Promise<SecurityResult<readonly DeviceDto[]>> {
  try {
    return { ok: true, data: (await apiFetch<readonly DeviceDto[]>('/auth/sessions')).data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw error;
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
}

export const signOutDevice = async (id: string) => post(`/auth/sessions/${encodeURIComponent(id)}/revoke`);

export const signOutOtherDevices = async () => post<{ revoked: number }>('/auth/sessions/revoke-others');
