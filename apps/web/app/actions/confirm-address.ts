'use server';

/**
 * Web · app/actions/confirm-address.ts
 * The questions and answers behind a mailed link that may be the first proof of
 * an address.
 *
 * The session of this browser is sent along: a sign-up letter opened where the
 * sign-up happened confirms by itself, and anywhere else asks for its password.
 * Layer: web/actions.
 */

import { cookies, headers } from 'next/headers';

import { askAuth, type AuthRefusal } from '../../lib/auth-call';
import { SESSION_COOKIE } from '../../lib/auth-entry';
import { browserLocale } from '../../lib/unreachable';

export async function confirmAddress(input: {
  token: string;
  password?: string;
}): Promise<{ ok: true } | AuthRefusal> {
  const session = (await cookies()).get(SESSION_COOKIE);
  const answer = await askAuth('/auth/verify-email', {
    body: input,
    cookie: session ? `df_session=${session.value}` : undefined,
  });
  return answer.ok ? { ok: true } : answer;
}

/** What an account somebody never confirmed holds, for the one holding its link. */
export interface HeldThings {
  readonly stores: readonly {
    readonly name: string;
    readonly createdAt: string;
    readonly otherPeople: number;
  }[];
  readonly companies: readonly string[];
}

export type AddressChoice = 'keep' | 'fresh';

export interface ResetPreview {
  readonly startsAfresh: boolean;
  readonly holds: HeldThings | null;
}

/**
 * What a reset link opens, without spending it.
 *
 * A link that is no longer good answers "nothing special": the form says why
 * when it is sent, and until then it is the ordinary form.
 */
export async function previewReset(token: string): Promise<ResetPreview> {
  const answer = await askAuth<ResetPreview>(
    `/auth/reset-password/preview?token=${encodeURIComponent(token)}`,
    { method: 'GET' },
  );
  return answer.ok ? answer.data : { startsAfresh: false, holds: null };
}

type Settled = { ok: true; toReview: boolean } | AuthRefusal;

/** With the language of the page: an account that starts here has none of its own yet. */
async function settle(path: string, input: object): Promise<Settled> {
  const locale = browserLocale((await headers()).get('accept-language'));
  const answer = await askAuth<{ toReview?: boolean }>(path, { body: { ...input, locale } });
  return answer.ok ? { ok: true, toReview: answer.data.toReview === true } : answer;
}

export async function setNewPassword(input: {
  token: string;
  password: string;
  choice?: AddressChoice | null;
}): Promise<Settled> {
  return settle('/auth/reset-password', input);
}

export async function acceptInvitation(input: {
  token: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  choice?: AddressChoice | null;
}): Promise<Settled> {
  return settle('/auth/invitations/accept', input);
}
