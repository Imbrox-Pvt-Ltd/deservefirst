/**
 * Web · lib/auth-flow.ts
 * Reading a login flow back from its `rid`, and knowing where it belongs.
 *
 * This is what makes the URL structure real rather than decorative. The step
 * lives on the server and the URL carries only the rid, so a reload part-way
 * through restores the screen instead of dropping the person back at the start.
 *
 * It also means the URL cannot lie. Every auth page checks the flow's actual
 * step against the page it is on and redirects if they disagree, so pasting
 * /signup?rid=… for a flow that is waiting for a password lands on the password
 * screen rather than rendering a form that would be rejected.
 * Layer: web.
 */

import { askAuth, type AuthRefusal } from './auth-call';

export type FlowStep = 'lookup' | 'password' | 'signup' | 'mfa' | 'store-select' | 'complete';
export type FlowIntent = 'store' | 'partner';

export interface AuthFlow {
  readonly rid: string;
  readonly step: FlowStep;
  readonly intent: FlowIntent;
  readonly email: string | null;
}

/**
 * Null for an unknown or expired rid — "start again" is the honest answer.
 *
 * A refusal when nobody could say. That used to be null too, so one busy moment
 * threw away a sign-in that was still good.
 */
export async function readFlow(rid: string): Promise<AuthFlow | AuthRefusal | null> {
  const answer = await askAuth<AuthFlow | null>(`/auth/flow/${encodeURIComponent(rid)}`, { method: 'GET' });
  if (answer.ok) return answer.data ?? null;
  return answer.retry ? answer : null;
}

/**
 * The URL a flow belongs at, mirroring the captured reference:
 *   /lookup?rid=…                            email, and the password that follows
 *   /signup?rid=…&signup_strategy=password    creating the account
 *
 * `signup_strategy` names the sign-in method being used, and it is the same
 * string as the method's id in the registry — so the URL and the registry
 * cannot disagree about what "password" means.
 */
export function urlForStep(flow: AuthFlow, returnPath?: string | null): string {
  const params = new URLSearchParams({ rid: flow.rid });
  if (returnPath) params.set('returnPath', returnPath);

  if (flow.step === 'signup') {
    params.set('signup_strategy', 'password');
    return `/signup?${params.toString()}`;
  }

  // lookup and password share a page: both are "identify yourself", and the
  // server says which of the two is being asked for.
  return `/lookup?${params.toString()}`;
}
