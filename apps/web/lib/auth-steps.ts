/**
 * Web · lib/auth-steps.ts
 * Which steps of a sign-in have a screen, and the address of each.
 *
 * Apart from `auth-flow.ts` because the forms need it in the browser, and that
 * file reads the flow on the server.
 * Layer: web.
 */

export type FlowStep = 'lookup' | 'password' | 'signup' | 'mfa' | 'store-select' | 'complete';

/** The steps that have a screen. After the others the sign-in is over. */
const OPEN_STEPS = ['lookup', 'password', 'signup', 'mfa'] as const;
type OpenStep = (typeof OPEN_STEPS)[number];

export const isOpenStep = (step: string | undefined): step is OpenStep =>
  (OPEN_STEPS as readonly (string | undefined)[]).includes(step);

/**
 * The URL an open flow belongs at, mirroring the captured reference:
 *   /lookup?rid=…                            email, password and two-step code
 *   /signup?rid=…&signup_strategy=password    creating the account
 *
 * `signup_strategy` names the sign-in method being used, and it is the same
 * string as the method's id in the registry — so the URL and the registry
 * cannot disagree about what "password" means.
 *
 * Only an open step has one. This used to answer `/lookup` for a finished flow
 * as well, and `/lookup` sent a finished flow here.
 */
export function urlForStep(
  flow: { readonly rid: string; readonly step: OpenStep },
  returnPath?: string | null,
): string {
  const params = new URLSearchParams({ rid: flow.rid });
  if (returnPath && returnPath !== '/') params.set('returnPath', returnPath);

  if (flow.step === 'signup') {
    params.set('signup_strategy', 'password');
    return `/signup?${params.toString()}`;
  }
  return `/lookup?${params.toString()}`;
}
