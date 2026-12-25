/**
 * Web · app/account/security/page.tsx
 * The person's own security settings.
 *
 * Under /account rather than inside a store, per §8.4. Two-step belongs to the
 * PERSON and spans every store they can open — inside a store it would have to
 * be turned on twice by anybody with two shops, and a partner with no store
 * would have nowhere to turn it on at all.
 *
 * **B82-014.** The route resolves the session and reads the flag; the heading
 * and the sentence under it live in `AccountSecurityScreen`, which is a client
 * component and can therefore reach the catalogue.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { listDevices } from '../../actions/account-security';
import { AccountSecurityScreen } from '../../../components/account/AccountSecurityScreen';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch } from '../../../lib/api';
import { signInUrl } from '../../../lib/auth-entry';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { keepOpen } from '../../../lib/keep-open';
import { readSession } from '../../../lib/stores';

export default adminScreen('/account/security', keepOpen(async function AccountSecurityPage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl('/account/security'));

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

  return <AccountSecurityScreen mfaEnabled={mfaEnabled} devices={await listDevices()} />;
}));
