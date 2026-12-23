/**
 * Web · lib/leave-account.ts
 * Signing out from a screen: what was kept on this device goes first.
 *
 * Before the server is asked, not after: the answer may take this screen away,
 * and somebody leaving a shared computer must leave nothing on it either way.
 * Layer: web/lib.
 */

import { signOut } from '../app/actions/auth';
import { forgetDrafts } from './device-drafts';

export function leaveAccount(): Promise<void> {
  forgetDrafts();
  return signOut();
}
