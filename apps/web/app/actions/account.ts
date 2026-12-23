'use server';

/**
 * Web · app/actions/account.ts
 * A person's own name and language.
 * Layer: web/actions.
 */

import { headers } from 'next/headers';

import { apiFetch, refusal } from '../../lib/api';
import { browserLocale } from '../../lib/unreachable';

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

/**
 * A new account goes on in the language it was signed up in.
 *
 * Accounts start in English, and from then on the account decides rather than
 * the browser. Best effort: the account page can change it, and nobody is kept
 * out over it.
 */
export async function keepSignupLanguage(): Promise<void> {
  await saveAccount({ locale: browserLocale((await headers()).get('accept-language')) });
}
