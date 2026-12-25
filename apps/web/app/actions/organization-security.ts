'use server';

/**
 * Web · app/actions/organization-security.ts
 * Changing what an organization asks of whoever comes in.
 *
 * Each call says which organization the page was about. One browser has one
 * open store, and a rule must not land in another company because a second tab
 * opened one of its stores.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { ApiError, apiFetch, refusal } from '../../lib/api';
import type { ActivityDto, PolicyAudience } from '../../lib/organization-security';
import type { StaffResult } from './staff';

export interface PolicyForm {
  readonly name: string;
  readonly addresses: readonly string[];
  readonly appliesTo: PolicyAudience;
  readonly enabled: boolean;
}

export interface SecurityResult extends StaffResult {
  readonly id?: string;
  /** The field the refusal is about. */
  readonly field?: string;
}

const address = (path: string, organizationId: string, more = '') =>
  `/auth/organization/${path}?organization=${encodeURIComponent(organizationId)}${more}`;

async function send(method: string, path: string, organizationId: string, body?: unknown): Promise<SecurityResult> {
  try {
    const { data } = await apiFetch<{ readonly id?: string }>(address(path, organizationId), {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    revalidatePath('/', 'layout');
    return { ok: true, id: data?.id };
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return {
      ok: false, error: message, params: messageValues,
      field: error instanceof ApiError ? error.pointer : undefined,
    };
  }
}

export const requireSecureSignIn = async (organizationId: string, required: boolean) =>
  send('PATCH', 'security', organizationId, { requireSecureSignIn: required });

export const addNetworkPolicy = async (organizationId: string, form: PolicyForm) =>
  send('POST', 'network-policies', organizationId, form);

export const saveNetworkPolicy = async (organizationId: string, id: string, form: PolicyForm, version: number) =>
  send('PATCH', `network-policies/${encodeURIComponent(id)}`, organizationId, { ...form, version });

export const removeNetworkPolicy = async (organizationId: string, id: string) =>
  send('DELETE', `network-policies/${encodeURIComponent(id)}`, organizationId);

/** What happened before the last entry shown. Null when it could not be read. */
export async function olderActivity(organizationId: string, before: string): Promise<ActivityDto | null> {
  try {
    return (await apiFetch<ActivityDto>(address('activity', organizationId, `&before=${encodeURIComponent(before)}`))).data;
  } catch {
    return null;
  }
}
