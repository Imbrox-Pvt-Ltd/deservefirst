'use server';

/**
 * Web · app/actions/partner-profile.ts
 * Making a partner organization, and changing what it says about itself.
 *
 * A refusal comes back with its key and the field it is about, never with what
 * was typed. When nothing answered, the form says so and keeps every word.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import type { PartnerProfile } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

export async function createPartnerOrganization(input: {
  readonly name: string;
  readonly profile: PartnerProfile;
  readonly agreed: boolean;
}): Promise<ContentResult<{ readonly id: string }>> {
  try {
    const { data } = await apiFetch<{ id: string }>('/partners', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    revalidatePath('/partners');
    return { ok: true, data: { id: data.id } };
  } catch (error) {
    return refusedWrite(error);
  }
}

export async function savePartnerSettings(
  partnerId: string,
  input: {
    readonly name: string;
    readonly websiteUrl: string | null;
    readonly profile: PartnerProfile;
    readonly version: number;
  },
): Promise<ContentResult<{ readonly version: number }>> {
  try {
    const { data } = await apiFetch<{ version: number }>(`/partners/${encodeURIComponent(partnerId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    // The name is in the frame around every page of this partner.
    revalidatePath(`/partners/${partnerId}`, 'layout');
    return { ok: true, data: { version: data.version } };
  } catch (error) {
    return refusedWrite(error);
  }
}
