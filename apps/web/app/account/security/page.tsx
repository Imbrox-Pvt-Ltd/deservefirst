/**
 * Web · app/account/security/page.tsx
 * The person's own security settings.
 *
 * Under /account rather than inside a store, per §8.4. Two-step belongs to the
 * PERSON and spans every store they can open — inside a store it would have to
 * be turned on twice by anybody with two shops, and a partner with no store
 * would have nowhere to turn it on at all.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { Page } from '@deservefirst/ui';

import { TwoStepSettings } from '../../../components/account/TwoStepSettings';
import { apiFetch } from '../../../lib/api';
import { signInUrl } from '../../../lib/auth-entry';
import { currentSession } from '../../../lib/stores';

export default async function AccountSecurityPage() {
  const session = await currentSession();
  if (!session) redirect(signInUrl('/account/security'));

  /**
   * Read fresh rather than from the session summary. Whether two-step is on is
   * exactly the thing this screen changes, and a value cached at sign-in would
   * show "Off" to somebody who turned it on a minute ago.
   */
  let mfaEnabled = false;
  try {
    const me = await apiFetch<{ mfaEnabled?: boolean }>('/auth/me');
    mfaEnabled = Boolean(me.data?.mfaEnabled);
  } catch {
    // Falls back to off, which offers "Turn on" — a wrong offer somebody can
    // recover from, where a wrong "Turn off" would be a dead end.
  }

  return (
    <Page title="Security" subtitle="How you sign in to your account." narrowWidth>
      <TwoStepSettings enabled={mfaEnabled} />
    </Page>
  );
}
