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

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

export type FlowStep = 'lookup' | 'password' | 'signup' | 'mfa' | 'store-select' | 'complete';
export type FlowIntent = 'store' | 'partner';

export interface AuthFlow {
  readonly rid: string;
  readonly step: FlowStep;
  readonly intent: FlowIntent;
  readonly email: string | null;
}

/** Null for an unknown or expired rid — "start again" is the honest answer. */
export async function readFlow(rid: string): Promise<AuthFlow | null> {
  try {
    const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/flow/${encodeURIComponent(rid)}`, {
      cache: 'no-store',
    });
    if (!response.ok) return null;

    const body = await response.json();
    return (body?.data ?? null) as AuthFlow | null;
  } catch {
    return null;
  }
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
