'use server';

/**
 * Web · app/actions/partner-records.ts
 * Sending a lead, answering one, and giving an app its icon.
 *
 * A refusal comes back with its key and the field it is about, never with what
 * was typed. The API decides everything; this only carries.
 * Layer: web/actions.
 */

import { revalidatePath } from 'next/cache';

import type { PartnerLeadAnswers, PartnerLeadKind } from '@deservefirst/contracts';

import { refusedWrite } from '../../lib/action-refusal';
import { apiFetch } from '../../lib/api';
import type { ContentResult } from '../../lib/content-admin';

const send = async <T,>(path: string, body: unknown, under: string): Promise<ContentResult<T>> => {
  try {
    const { data } = await apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });
    revalidatePath(under, 'layout');
    return { ok: true, data };
  } catch (error) {
    return refusedWrite(error);
  }
};

export async function submitPartnerLead(
  partnerId: string,
  kind: PartnerLeadKind,
  answers: PartnerLeadAnswers,
): Promise<ContentResult<{ readonly id: string }>> {
  return send(`/partners/${encodeURIComponent(partnerId)}/distribution/leads`, { ...answers, kind }, `/partners/${partnerId}`);
}

export async function saveAppIcon(
  partnerId: string,
  appId: string,
  svg: string | null,
): Promise<ContentResult<{ readonly navigationIcon: string | null }>> {
  return send(
    `/partners/${encodeURIComponent(partnerId)}/apps/${encodeURIComponent(appId)}/navigation-icon`,
    { svg },
    `/partners/${partnerId}`,
  );
}

export async function answerPartnerLead(
  leadId: string,
  input: { readonly accept: boolean; readonly answer: string },
): Promise<ContentResult<unknown>> {
  return send(`/platform/partner-leads/${encodeURIComponent(leadId)}/answer`, input, '/platform/partner-leads');
}
