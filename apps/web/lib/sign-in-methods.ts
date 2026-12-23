/**
 * Web · lib/sign-in-methods.ts
 * Reading what this install offers on a sign-in screen.
 *
 * Fetched on the SERVER and passed down as a prop, so the login screen renders
 * its full shape in one pass. Fetching it in the browser would mean the buttons
 * appear a moment after the form, which on the slowest screen we have is the
 * one that looks broken.
 *
 * A failure here returns an empty list rather than throwing. The password form
 * is rendered by the screen itself and does not depend on this, so a registry
 * that cannot be reached costs the alternatives — not the ability to log in.
 * Layer: web.
 */

import { visitorHeaders } from './request-facts';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

export type SignInSurface = 'login' | 'signup';
export type FlowIntent = 'store' | 'partner';
/** Who may create an account. An operator decides; see `/platform/users`. */
export type SignupPolicy = 'anyone' | 'invited';

export interface SignInMethod {
  readonly id: string;
  readonly kind: 'password' | 'passkey' | 'federated';
  readonly label: string;
  readonly available: boolean;
  /**
   * Where pressing this method STARTS — and why it is optional (**B82-036**).
   *
   * The registry on the server has carried a `startUrl` since it was written;
   * the `/auth/methods` response does not include it, so this is `undefined` on
   * every method today. Declared anyway, and read by the screen, because the
   * alternative is what the screen did instead: draw a button for every
   * `available` method and give it nowhere to go.
   *
   * Optional rather than required for the same reason the whole fetch is
   * forgiving — a registry that answers with a field missing must cost the
   * button, not the page. The screen treats "available with no start" exactly
   * as it treats "not available": named in the sentence, never drawn as a
   * control.
   */
  readonly startUrl?: string;
}

export interface SignInOffer {
  readonly methods: readonly SignInMethod[];
  /** Only what the screens say. The API refuses a sign-up whatever this was. */
  readonly accounts: SignupPolicy;
}

const NOTHING: SignInOffer = { methods: [], accounts: 'anyone' };

export async function signInOffer(surface: SignInSurface, intent: FlowIntent): Promise<SignInOffer> {
  try {
    const response = await fetch(
      `${BASE_URL}/${API_VERSION}/auth/methods?surface=${surface}&intent=${intent}`,
      { cache: 'no-store', headers: await visitorHeaders() },
    );
    if (!response.ok) return NOTHING;

    const body = await response.json();
    return { methods: body?.data?.methods ?? [], accounts: body?.data?.accounts === 'invited' ? 'invited' : 'anyone' };
  } catch {
    return NOTHING;
  }
}
