/**
 * Payments · domain/callback.ts
 * Deciding whether the thing telling us a payment succeeded really is the
 * provider.
 *
 * This is the single most dangerous surface in the platform. A callback that
 * says "resolved" turns into a merchant shipping goods, so an endpoint that
 * accepts an unauthenticated one is a way to order anything for free — and it
 * is reachable by anybody who can guess a URL.
 *
 * Three things have to be true before a callback is believed, and none of them
 * is sufficient alone:
 *
 *   **It is signed with THIS provider's secret.** Not any provider's: a signed
 *   callback from a legitimate provider A must not be able to resolve a session
 *   belonging to provider B, or the weakest app installed on the platform
 *   becomes the security of every payment on it.
 *
 *   **It is recent.** The signature covers a timestamp, so a captured callback
 *   cannot be replayed tomorrow.
 *
 *   **The move it asks for is legal.** Signature and freshness say who is
 *   speaking; the state machine says whether what they said is possible.
 *
 * The verification itself is the platform's existing webhook scheme, reused
 * rather than reinvented — a second signing format would be a second thing to
 * get subtly wrong, and integrators have already written code for this one.
 * Layer: domain (pure).
 */

import { verify } from '../../../core/webhooks/signing';

import { assertTransitionAllowed, type SessionStatus } from './session';

/** The header a provider signs its callback with. */
export const CALLBACK_SIGNATURE_HEADER = 'df-payment-signature';

export type CallbackRefusal =
  | 'unsigned'
  | 'bad_signature'
  | 'stale'
  | 'unknown_session'
  | 'provider_mismatch';

export class CallbackRefusedError extends Error {
  /**
   * 401 rather than 403 or 404.
   *
   * A caller who cannot prove who they are gets the same answer whether or not
   * the session exists — otherwise the endpoint becomes a way to discover which
   * session ids are real, one request at a time.
   */
  readonly status = 401;
  constructor(readonly refusal: CallbackRefusal) {
    super('This callback could not be verified.');
    this.name = 'CallbackRefusedError';
  }
}

export interface CallbackContext {
  /** The session named by the URL, if there is one. */
  readonly session: { readonly id: string; readonly providerId: string; readonly status: SessionStatus } | null;
  /** The provider the callback claims to be, and its secret. */
  readonly provider: { readonly id: string; readonly secret: string } | null;
  readonly body: string;
  readonly signature: string | null;
  readonly now?: Date;
}

/**
 * Whether to act on a callback, and if so whether it changes anything.
 *
 * Returns `ignore` for a repeat, because providers retry: a timeout on their
 * side lands the same `resolve` two or three times, and answering the second
 * with an error would report a failure for a payment that worked.
 *
 * The checks are ordered so that nothing is revealed before the caller has
 * proved themselves. Existence is checked LAST, after the signature — checking
 * it first would answer "is this a real session?" to anyone who asked.
 */
export function admitCallback(
  context: CallbackContext,
  intended: SessionStatus,
): 'apply' | 'ignore' {
  if (!context.signature) throw new CallbackRefusedError('unsigned');

  /**
   * A missing provider is treated as a bad signature, not as "unknown".
   *
   * There is no secret to verify against, and saying so would confirm that the
   * provider id in the URL does not exist.
   */
  if (!context.provider) throw new CallbackRefusedError('bad_signature');

  const result = verify(
    context.provider.secret,
    context.body,
    context.signature,
    context.now ?? new Date(),
  );

  if (!result.valid) {
    /**
     * A replay is distinguished from a forgery INTERNALLY, for the log; the
     * caller is told neither.
     *
     * The distinction is worth keeping because it means different things to
     * whoever reads it: forgeries are somebody attacking, while a burst of
     * stale ones is usually a provider retrying from a backed-up queue.
     */
    const stale = (result.reason ?? '').includes('tolerance');
    throw new CallbackRefusedError(stale ? 'stale' : 'bad_signature');
  }

  if (!context.session) throw new CallbackRefusedError('unknown_session');

  /**
   * The session must belong to the provider that signed.
   *
   * Without this, any installed payment app could resolve any other app's
   * sessions — the platform's payment security would be that of its weakest
   * installed provider.
   */
  if (context.session.providerId !== context.provider.id) {
    throw new CallbackRefusedError('provider_mismatch');
  }

  // Who is speaking is settled; whether what they said is possible is not.
  return assertTransitionAllowed(context.session.status, intended);
}
