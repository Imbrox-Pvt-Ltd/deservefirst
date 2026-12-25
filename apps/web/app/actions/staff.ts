'use server';

/**
 * Web · app/actions/staff.ts
 * Inviting colleagues, and giving, changing and ending their access.
 *
 * Every refusal comes back as the API's own reason, so the screen says it in
 * the reader's language.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { AccessChoiceDto } from '../../lib/staff-access';

export interface StaffResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

async function post(path: string, body: unknown = {}): Promise<StaffResult> {
  try {
    await apiFetch(`/auth/organization/${path}`, { method: 'POST', body: JSON.stringify(body) });
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
  // Both screens that show these people, whichever one asked.
  revalidatePath('/', 'layout');
  return { ok: true };
}

const id = encodeURIComponent;

export const inviteStaff = async (email: string, choice: AccessChoiceDto) =>
  post('invitations', { email, ...choice });

export const withdrawInvitation = async (membershipId: string) =>
  post(`invitations/${id(membershipId)}/revoke`);

export const setStaffAccess = async (userId: string, choice: AccessChoiceDto) =>
  post(`members/${id(userId)}/access`, choice);

export const removeStaffFromStore = async (userId: string, storeId: string) =>
  post(`members/${id(userId)}/stores/${id(storeId)}/remove`);

export const removeStaff = async (userId: string) => post(`members/${id(userId)}/remove`);

/** Out of every store of this organisation, on every device. What they may do stays. */
export const endStaffSessions = async (userId: string) => post(`members/${id(userId)}/end-sessions`);

/** The letter "Forgot password" sends, to their own address. */
export const sendPasswordLetter = async (userId: string) => post(`members/${id(userId)}/password-letter`);
