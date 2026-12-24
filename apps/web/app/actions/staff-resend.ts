'use server';

/**
 * Web · app/actions/staff-resend.ts
 * Sending an invitation again whose email came back, to the corrected address.
 *
 * The API gives the access chosen the first time; only the address is sent.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import { apiFetch, refusal } from '../../lib/api';
import type { StaffResult } from './staff';

export async function resendInvitation(membershipId: string, email: string): Promise<StaffResult> {
  try {
    await apiFetch(`/auth/organization/invitations/${encodeURIComponent(membershipId)}/resend`, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
  revalidatePath('/', 'layout');
  return { ok: true };
}
