'use server';

/**
 * Web · app/actions/account.ts
 * A person's own name and language.
 * Layer: web/actions.
 */

import { apiFetch, refusal } from '../../lib/api';

export interface AccountResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export async function saveAccount(patch: {
  firstName?: string;
  lastName?: string;
  locale?: string;
}): Promise<AccountResult> {
  try {
    await apiFetch('/auth/me', { method: 'PATCH', body: JSON.stringify(patch) });
    return { ok: true };
  } catch (error) {
    const { message, messageValues } = refusal(error);
    return { ok: false, error: message, params: messageValues };
  }
}
