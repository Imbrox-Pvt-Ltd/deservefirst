/**
 * Web · components/account/AccountNotices.tsx
 * What a person still has to do about their own account, above their screens.
 *
 * An address nobody confirmed is one a stranger could have typed, so it is said
 * wherever somebody is signed in and not only inside a store.
 * Layer: web.
 */

import { headers } from 'next/headers';

import { apiFetch } from '../../lib/api';
import { AccessReviewNotice } from './AccessReviewNotice';
import { VerifyEmailNotice } from './VerifyEmailNotice';

interface Me {
  readonly email: string;
  readonly emailVerified: boolean;
  readonly accessToReview?: boolean;
}

export async function AccountNotices({ inCard = false }: { readonly inCard?: boolean }) {
  // An unreachable answer means no notice: these are reminders, not gates.
  const me = await apiFetch<Me>('/auth/me').then((answer) => answer.data, () => null);
  const here = (await headers()).get('x-df-path') ?? '';
  const waiting = me?.accessToReview && !here.startsWith('/account/access');
  if (!me || (me.emailVerified && !waiting)) return null;
  return (
    <div style={{ padding: inCard ? 0 : '16px 20px 0', display: 'grid', gap: 12 }}>
      {me.emailVerified ? null : <VerifyEmailNotice email={me.email} />}
      {waiting ? <AccessReviewNotice /> : null}
    </div>
  );
}
