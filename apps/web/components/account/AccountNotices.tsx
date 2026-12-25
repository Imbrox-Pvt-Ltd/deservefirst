/**
 * Web · components/account/AccountNotices.tsx
 * What a person still has to do about their own account, above their screens.
 *
 * An address nobody confirmed is one a stranger could have typed, so it is said
 * wherever somebody is signed in and not only inside a store.
 * Layer: web.
 */

import { cache } from 'react';
import { headers } from 'next/headers';

import { apiFetch } from '../../lib/api';
import { AccessReviewNotice } from './AccessReviewNotice';
import { AccessPausedNotice, type PausedSeatDto } from './AccessPausedNotice';
import { VerifyEmailNotice } from './VerifyEmailNotice';

interface Me {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly accessToReview?: boolean;
  readonly accessPaused?: readonly PausedSeatDto[];
}

// An unreachable answer means no notice: these are reminders, not gates.
const readMe = cache(() => apiFetch<Me>('/auth/me').then((answer) => answer.data, () => null));

/** Who is signed in, for the foot of the settings. */
export async function signedInPerson(): Promise<{ name: string; email: string } | null> {
  const me = await readMe();
  return me && { name: [me.firstName, me.lastName].filter(Boolean).join(' '), email: me.email };
}

/** Whether a store this person works in waits for its owner to let them back. */
export const hasPausedAccess = async () => ((await readMe())?.accessPaused ?? []).length > 0;

export async function AccountNotices({ inCard = false }: { readonly inCard?: boolean }) {
  const me = await readMe();
  const here = (await headers()).get('x-df-path') ?? '';
  const waiting = me?.accessToReview && !here.startsWith('/account/access');
  const paused = me?.accessPaused ?? [];
  if (!me || (me.emailVerified && !waiting && paused.length === 0)) return null;
  return (
    <div className="df-notices" style={{ padding: inCard ? 0 : '16px 20px 0', display: 'grid', gap: 12 }}>
      {me.emailVerified ? null : <VerifyEmailNotice email={me.email} />}
      {waiting ? <AccessReviewNotice /> : null}
      {paused.length > 0 ? <AccessPausedNotice paused={paused} /> : null}
    </div>
  );
}
