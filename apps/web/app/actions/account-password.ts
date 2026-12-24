'use server';

/**
 * Web · app/actions/account-password.ts
 * Changing one's own password while signed in.
 *
 * The answer carries a renewed session, which has to reach the browser: the old
 * one ends at once. So this asks the way signing in does, and not through
 * `apiFetch`, which has no cookie to hand back. A password belongs to no store.
 * Layer: web/actions.
 */

import { askAuth } from '../../lib/auth-call';
import { adoptRenewedSession, sentSession } from '../../lib/session-cookie';
import type { StaffResult } from './staff';

/** Ends every other session, and says how many. */
export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<StaffResult & { readonly revoked?: number }> {
  const answer = await askAuth<{ revoked: number }>('/auth/me/password', {
    body: { currentPassword, newPassword },
    cookie: await sentSession(),
  });
  if (!answer.ok) return { ok: false, error: answer.error, params: answer.params };
  await adoptRenewedSession(answer.setCookie);
  return { ok: true, revoked: answer.data.revoked };
}
