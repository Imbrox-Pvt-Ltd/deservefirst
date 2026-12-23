'use server';

/**
 * Web · app/actions/email-requests.ts
 * Asking for an email: a password-reset link, or another confirmation.
 *
 * Both say when no email can be sent. "Check your inbox" for a message nobody
 * sent leaves a person waiting for something that is not coming.
 * Layer: web/actions.
 */

import { apiFetch, refusal } from '../../lib/api';
import { askAuth, type AuthRefusal } from '../../lib/auth-call';

export interface EmailRequest {
  readonly ok: boolean;
  /** An i18n key when the API gave one, and its own words otherwise. */
  readonly error?: string;
}

async function ask(path: string, body: object): Promise<EmailRequest> {
  try {
    await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: refusal(error).message };
  }
}

/**
 * The API answers alike for an address it knows and one it does not, failures
 * included, so passing its refusal on tells nobody which addresses exist.
 */
export async function requestResetLink(email: string): Promise<{ ok: true } | AuthRefusal> {
  const answer = await askAuth('/auth/forgot-password', { body: { email } });
  return answer.ok ? { ok: true } : answer;
}

export async function resendConfirmation(): Promise<EmailRequest> {
  return ask('/auth/resend-verification', {});
}
