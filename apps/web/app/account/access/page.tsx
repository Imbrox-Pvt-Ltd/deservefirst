/**
 * Web · app/account/access/page.tsx
 * Who and what else can reach the stores of an account its owner kept.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { AccessReview, type WaitingAccessDto } from '../../../components/account/AccessReview';
import { ErrorState } from '../../../components/ErrorState';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../lib/api';
import { signInUrl } from '../../../lib/auth-entry';
import { readSession } from '../../../lib/stores';

export default adminScreen('/account/access', async function AccessReviewPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl('/account/access'));

  let waiting: readonly WaitingAccessDto[];
  try {
    waiting = (await apiFetch<readonly WaitingAccessDto[]>('/auth/access-review')).data;
  } catch (error) {
    return <ErrorState pageTitle="access.review.title" title="error.load" resource="access.review.title" {...refusal(error)} />;
  }
  return <AccessReview waiting={waiting} />;
});
