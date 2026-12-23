'use server';

/**
 * Web · app/actions/account.ts
 * A person's own name and language, and joining by invitation with a name.
 * Layer: web/actions.
 */

import { headers } from 'next/headers';

import { apiFetch, refusal } from '../../lib/api';
import { askAuth, type AuthRefusal } from '../../lib/auth-call';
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

export interface InvitationOffer {
  readonly storeNames: readonly string[];
  readonly role: { readonly name: string; readonly preset: string | null } | null;
  readonly wholeOrganization: boolean;
}

/** What the link would open. Null when that cannot be said, which stops nobody joining. */
export async function invitationOffer(token: string): Promise<InvitationOffer | null> {
  const answer = await askAuth<InvitationOffer>(
    `/auth/invitations/preview?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  return answer.ok ? answer.data : null;
}

/** Unauthenticated: the link is the credential, and the person has no seat yet. */
export async function joinByInvitation(input: {
  token: string;
  password?: string;
  firstName?: string;
  lastName?: string;
}): Promise<{ ok: true } | AuthRefusal> {
  // The language they just read the page in is the one their admin opens in.
  const locale = browserLocale((await headers()).get('accept-language'));
  const answer = await askAuth('/auth/invitations/accept', { body: { ...input, locale } });
  return answer.ok ? { ok: true } : answer;
}
