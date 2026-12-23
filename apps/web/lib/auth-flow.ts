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
import { afterSignInUrl, startAgainUrl } from './auth-entry';
import { isOpenStep, urlForStep, type FlowStep } from './auth-steps';
import { readSession } from './stores';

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

export type Resumed =
  | { readonly kind: 'here'; readonly flow: AuthFlow }
  | { readonly kind: 'elsewhere'; readonly url: string }
  | { readonly kind: 'noAnswer'; readonly refusal: AuthRefusal };

/**
 * What a sign-in screen opened with a `rid` should do.
 *
 * A flow that is over, expired or unknown has no screen. The browser that
 * finished it is signed in and goes on; any other is told to start again.
 */
export async function resumeFlow(
  rid: string,
  screen: '/lookup' | '/signup',
  returnPath: string | null,
): Promise<Resumed> {
  const flow = await readFlow(rid);
  if (flow && 'ok' in flow) return { kind: 'noAnswer', refusal: flow };

  if (flow && isOpenStep(flow.step)) {
    const url = urlForStep({ rid: flow.rid, step: flow.step }, returnPath);
    return url.startsWith(`${screen}?`) ? { kind: 'here', flow } : { kind: 'elsewhere', url };
  }

  const session = await readSession();
  // No answer about the session is said, with a way to try again, one page on.
  const signedIn = session.kind === 'session' || (flow !== null && session.kind === 'failed');
  return { kind: 'elsewhere', url: signedIn ? afterSignInUrl(returnPath) : startAgainUrl(returnPath) };
}
